import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Node as PmNode } from '@tiptap/pm/model';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Code2,
  Lightbulb,
  ListChecks,
  ListTree,
  Loader2,
  Plus,
  Radical,
  Table2,
  Trash2,
} from 'lucide-react';
import type { Page, TiptapDocJson } from '../db';
import {
  computeDocDigest,
  countWordsAndReadingTime,
  extractLegacyGoogleDoc,
  extractTextFromTiptapNode,
  getJsonByteSize,
  MAX_PAGE_HARD_BYTES,
  MAX_PAGE_WARN_BYTES,
  resolveInitialTiptapDoc,
  sanitizeTiptapJson,
} from '../utils/tiptapContent';
import { createEditorExtensions } from './editor/tiptapExtensions';
import { EditorBubbleMenu } from './editor/EditorBubbleMenu';
import {
  MathEditPopover,
  type MathModalState,
} from './editor/MathEditPopover';
import { TableOfContents } from './editor/TableOfContents';
import { LegacyGoogleDocBanner } from './editor/LegacyGoogleDocBanner';

export interface SaveDocPayload {
  docJson: TiptapDocJson;
  wordCount: number;
  contentVersion: 'tiptap-v1';
}

interface EditorProps {
  page: Page;
  theme: 'light' | 'dark';
  onSaveDoc: (pageId: number, payload: SaveDocPayload) => Promise<void>;
  onDetachLegacyGoogleDoc?: (pageId: number) => Promise<void>;
  onStatsChange?: (stats: { wordCount: number; readingMinutes: number }) => void;
}

export function Editor({
  page,
  theme,
  onSaveDoc,
  onDetachLegacyGoogleDoc,
  onStatsChange,
}: EditorProps) {
  const pageId = page.id ?? 0;
  const legacyGoogleDoc = useMemo(() => extractLegacyGoogleDoc(page), [page]);

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [notice, setNotice] = useState<{ type: 'warn' | 'error'; text: string } | null>(null);
  const [mathModal, setMathModal] = useState<MathModalState | null>(null);
  const [showToc, setShowToc] = useState<boolean>(true);
  const [isInTable, setIsInTable] = useState<boolean>(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Các ref chống xung đột useLiveQuery / Firestore / IME tiếng Việt (tham khảo pattern JournalView.tsx)
  const onSaveDocRef = useRef(onSaveDoc);
  onSaveDocRef.current = onSaveDoc;

  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;

  const isComposingRef = useRef(false);
  const isFocusedRef = useRef(false);
  const dirtyPageIdRef = useRef<number | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<{
    pageId: number;
    docJson: TiptapDocJson;
    wordCount: number;
  } | null>(null);
  const saveSeqByPageRef = useRef(new Map<number, number>());
  const inFlightSavesByPageRef = useRef(new Map<number, number>());
  const inFlightSavePromiseRef = useRef<Promise<void> | null>(null);
  const lastSavedDigestRef = useRef<{ pageId: number; digest: string } | null>(null);
  const loadedPageIdRef = useRef<number | null>(null);

  const bumpPageSaveSeq = useCallback((targetPageId: number) => {
    const next = (saveSeqByPageRef.current.get(targetPageId) ?? 0) + 1;
    saveSeqByPageRef.current.set(targetPageId, next);
    return next;
  }, []);

  const isPageSaveInFlight = useCallback((targetPageId: number) => {
    return (inFlightSavesByPageRef.current.get(targetPageId) ?? 0) > 0;
  }, []);

  const persistSave = useCallback(
    async (payload: { pageId: number; docJson: TiptapDocJson; wordCount: number }) => {
      if (!payload.pageId) return;
      const seq = bumpPageSaveSeq(payload.pageId);
      const prevCount = inFlightSavesByPageRef.current.get(payload.pageId) ?? 0;
      inFlightSavesByPageRef.current.set(payload.pageId, prevCount + 1);
      setSaveState('saving');

      const run = (async () => {
        try {
          const { doc: sanitizedDoc, strippedBase64Count } = sanitizeTiptapJson(
            payload.docJson
          );
          const bytes = getJsonByteSize(sanitizedDoc);

          if (bytes > MAX_PAGE_HARD_BYTES) {
            if (saveSeqByPageRef.current.get(payload.pageId) === seq) {
              setSaveState('error');
              setNotice({
                type: 'error',
                text: `Nội dung trang (${Math.round(bytes / 1024)} KB) vượt giới hạn an toàn Firestore (1 MiB). Hãy rút gọn hoặc tách sang trang con.`,
              });
            }
            return;
          }

          if (strippedBase64Count > 0) {
            setNotice({
              type: 'warn',
              text: 'Đã tự động chặn dữ liệu ảnh base64 để tránh chạm giới hạn 1 MiB/document của Firestore.',
            });
          } else if (bytes > MAX_PAGE_WARN_BYTES) {
            setNotice({
              type: 'warn',
              text: `Trang khá dài (${Math.round(bytes / 1024)} KB / 950 KB). Khuyến nghị tách bớt sang trang con để đồng bộ nhanh hơn.`,
            });
          } else if (saveSeqByPageRef.current.get(payload.pageId) === seq) {
            setNotice(null);
          }

          if (saveSeqByPageRef.current.get(payload.pageId) !== seq) return;

          const digest = computeDocDigest(sanitizedDoc);
          lastSavedDigestRef.current = {
            pageId: payload.pageId,
            digest,
          };

          await onSaveDocRef.current(payload.pageId, {
            docJson: sanitizedDoc,
            wordCount: payload.wordCount,
            contentVersion: 'tiptap-v1',
          });

          if (saveSeqByPageRef.current.get(payload.pageId) === seq) {
            if (
              pendingSaveRef.current?.pageId !== payload.pageId &&
              dirtyPageIdRef.current === payload.pageId
            ) {
              dirtyPageIdRef.current = null;
            }
            setSaveState('saved');
          }
        } catch (err) {
          if (saveSeqByPageRef.current.get(payload.pageId) === seq) {
            setSaveState('error');
            setNotice({
              type: 'error',
              text:
                err instanceof Error
                  ? `Không thể lưu tài liệu: ${err.message}`
                  : 'Không thể lưu tài liệu. Vui lòng thử lại.',
            });
          }
        } finally {
          const cur = (inFlightSavesByPageRef.current.get(payload.pageId) ?? 1) - 1;
          if (cur <= 0) {
            inFlightSavesByPageRef.current.delete(payload.pageId);
          } else {
            inFlightSavesByPageRef.current.set(payload.pageId, cur);
          }
        }
      })();

      inFlightSavePromiseRef.current = run;
      try {
        await run;
      } finally {
        if (inFlightSavePromiseRef.current === run) {
          inFlightSavePromiseRef.current = null;
        }
      }
    },
    [bumpPageSaveSeq]
  );

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (pending) {
      pendingSaveRef.current = null;
      await persistSave(pending);
    }
    if (inFlightSavePromiseRef.current) {
      await inFlightSavePromiseRef.current;
    }
  }, [persistSave]);

  const scheduleDocSave = useCallback(
    (
      targetPageId: number,
      docJson: TiptapDocJson,
      wordCount: number,
      immediate = false
    ) => {
      if (!targetPageId) return;
      dirtyPageIdRef.current = targetPageId;
      pendingSaveRef.current = {
        pageId: targetPageId,
        docJson,
        wordCount,
      };
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (immediate) {
        void flushPendingSave();
        return;
      }
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        if (isComposingRef.current) return;
        void flushPendingSave();
      }, 380);
    },
    [flushPendingSave]
  );

  const handleClickInlineMath = useCallback((node: PmNode, pos: number) => {
    setMathModal({
      mode: 'inline',
      initialLatex: String(node.attrs?.latex || ''),
      pos,
    });
  }, []);

  const handleClickBlockMath = useCallback((node: PmNode, pos: number) => {
    setMathModal({
      mode: 'block',
      initialLatex: String(node.attrs?.latex || ''),
      pos,
    });
  }, []);

  const handleOpenMathModal = useCallback((mode: 'block' | 'inline') => {
    setMathModal({
      mode,
      initialLatex: '',
    });
  }, []);

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        onClickInlineMath: handleClickInlineMath,
        onClickBlockMath: handleClickBlockMath,
        onOpenMathModal: handleOpenMathModal,
      }),
    [handleClickInlineMath, handleClickBlockMath, handleOpenMathModal]
  );

  const initialDoc = useMemo(() => resolveInitialTiptapDoc(page), [page.id]);

  const editor = useEditor({
    extensions,
    content: initialDoc,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        class: 'ed-prosemirror',
        lang: 'vi',
        spellcheck: 'false',
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
        if (anchor && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          window.open(anchor.href, '_blank', 'noopener,noreferrer');
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0) {
          const hasImage = Array.from(files).some((f) => f.type.startsWith('image/'));
          if (hasImage) {
            event.preventDefault();
            setNotice({
              type: 'warn',
              text: 'Không dán ảnh trực tiếp dạng base64 vào tài liệu để tránh vượt giới hạn 1 MiB của Firestore. Hỗ trợ tải ảnh lên Google Drive sẽ có ở Đợt 2.',
            });
            return true;
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          const hasImage = Array.from(files).some((f) => f.type.startsWith('image/'));
          if (hasImage) {
            event.preventDefault();
            setNotice({
              type: 'warn',
              text: 'Không kéo-thả ảnh trực tiếp dạng base64 vào tài liệu để tránh vượt giới hạn 1 MiB của Firestore.',
            });
            return true;
          }
        }
        return false;
      },
    },
    onFocus: () => {
      isFocusedRef.current = true;
    },
    onBlur: () => {
      isFocusedRef.current = false;
      if (!isComposingRef.current) {
        void flushPendingSave();
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      setIsInTable(ed.isActive('table'));
    },
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON() as TiptapDocJson;
      const plain = extractTextFromTiptapNode(json);
      const stats = countWordsAndReadingTime(plain);
      onStatsChangeRef.current?.(stats);
      setIsInTable(ed.isActive('table'));
      scheduleDocSave(pageIdRef.current, json, stats.wordCount, false);
    },
  });

  // Gắn lắng nghe IME tiếng Việt trực tiếp trên ProseMirror DOM (Unikey / IBus / Telex / VNI)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom;

    const onCompositionStart = () => {
      isComposingRef.current = true;
    };
    const onCompositionEnd = () => {
      isComposingRef.current = false;
      const json = editor.getJSON() as TiptapDocJson;
      const plain = extractTextFromTiptapNode(json);
      const stats = countWordsAndReadingTime(plain);
      onStatsChangeRef.current?.(stats);
      scheduleDocSave(pageIdRef.current, json, stats.wordCount, false);
    };

    dom.addEventListener('compositionstart', onCompositionStart);
    dom.addEventListener('compositionend', onCompositionEnd);
    return () => {
      dom.removeEventListener('compositionstart', onCompositionStart);
      dom.removeEventListener('compositionend', onCompositionEnd);
    };
  }, [editor, scheduleDocSave]);

  // Đồng bộ nội dung khi đổi trang hoặc nhận thay đổi từ thiết bị khác (không ghi đè khi đang gõ/IME/tự lưu)
  useEffect(() => {
    if (!editor || editor.isDestroyed || !pageId) return;

    const incomingDoc = resolveInitialTiptapDoc(page);
    const incomingDigest = computeDocDigest(incomingDoc);
    const isFreshLoad = loadedPageIdRef.current !== pageId;

    if (isFreshLoad) {
      void flushPendingSave();
      loadedPageIdRef.current = pageId;
      dirtyPageIdRef.current = null;
      isComposingRef.current = false;
      setSaveState('idle');
      setNotice(null);

      const currentDigest = computeDocDigest(editor.getJSON() as TiptapDocJson);
      if (currentDigest !== incomingDigest) {
        editor.commands.setContent(incomingDoc, { emitUpdate: false });
      }
      lastSavedDigestRef.current = { pageId, digest: incomingDigest };
      const stats = countWordsAndReadingTime(extractTextFromTiptapNode(incomingDoc));
      onStatsChangeRef.current?.(stats);
      return;
    }

    // Bỏ qua nếu chính là echo từ bản client vừa lưu
    if (
      lastSavedDigestRef.current &&
      lastSavedDigestRef.current.pageId === pageId &&
      lastSavedDigestRef.current.digest === incomingDigest
    ) {
      return;
    }

    // Không ghi đè nếu người dùng đang gõ, đang compose IME hoặc còn bản lưu đang chờ/chạy
    if (
      isFocusedRef.current ||
      isComposingRef.current ||
      editor.view.composing ||
      dirtyPageIdRef.current === pageId ||
      pendingSaveRef.current?.pageId === pageId ||
      isPageSaveInFlight(pageId)
    ) {
      return;
    }

    editor.commands.setContent(incomingDoc, { emitUpdate: false });
    lastSavedDigestRef.current = { pageId, digest: incomingDigest };
    const stats = countWordsAndReadingTime(extractTextFromTiptapNode(incomingDoc));
    onStatsChangeRef.current?.(stats);
  }, [
    editor,
    pageId,
    page.docJson,
    page.content,
    page.updatedAt,
    flushPendingSave,
    isPageSaveInFlight,
  ]);

  // Flush mọi thay đổi đang chờ khi ẩn tab hoặc unmount
  useEffect(() => {
    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingSave();
      }
    };
    window.addEventListener('pagehide', handleVisibilityOrHide);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    return () => {
      window.removeEventListener('pagehide', handleVisibilityOrHide);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      void flushPendingSave();
    };
  }, [flushPendingSave]);

  const handleSaveMath = (latex: string, modalState: MathModalState) => {
    if (!editor || editor.isDestroyed) return;
    if (modalState.mode === 'block') {
      if (typeof modalState.pos === 'number') {
        editor
          .chain()
          .focus()
          .updateBlockMath({ latex, pos: modalState.pos })
          .run();
      } else {
        editor.chain().focus().insertBlockMath({ latex }).run();
      }
    } else {
      if (typeof modalState.pos === 'number') {
        editor
          .chain()
          .focus()
          .updateInlineMath({ latex, pos: modalState.pos })
          .run();
      } else {
        const chain = editor.chain().focus();
        if (!editor.state.selection.empty) {
          chain.deleteSelection();
        }
        chain.insertInlineMath({ latex }).run();
      }
    }
    setMathModal(null);
  };

  const handleDeleteMath = (modalState: MathModalState) => {
    if (!editor || editor.isDestroyed || typeof modalState.pos !== 'number') {
      setMathModal(null);
      return;
    }
    if (modalState.mode === 'block') {
      editor.chain().focus().deleteBlockMath({ pos: modalState.pos }).run();
    } else {
      editor.chain().focus().deleteInlineMath({ pos: modalState.pos }).run();
    }
    setMathModal(null);
  };

  return (
    <div className={`editor-wrapper ed-root ${theme === 'dark' ? 'ed-dark' : 'ed-light'}`}>
      {legacyGoogleDoc && (
        <LegacyGoogleDocBanner
          doc={legacyGoogleDoc}
          onDetach={
            onDetachLegacyGoogleDoc && pageId
              ? () => void onDetachLegacyGoogleDoc(pageId)
              : undefined
          }
        />
      )}

      {/* Thanh công cụ chèn nhanh khối + trạng thái lưu + bật/tắt Mục lục */}
      <div className="ed-toolbar">
        <div className="ed-toolbar-left">
          <button
            type="button"
            className="ed-tool-chip"
            onClick={() => handleOpenMathModal('block')}
            title="Chèn Khối Toán học KaTeX (hoặc gõ /toan)"
          >
            <Radical size={13} />
            <span>KaTeX</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            onClick={() => editor?.chain().focus().setDetails().run()}
            title="Chèn Danh sách Toggle đóng/mở (hoặc gõ /toggle)"
          >
            <ChevronRight size={13} />
            <span>Toggle</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            onClick={() =>
              editor?.chain().focus().insertCallout({ icon: '💡', tone: 'teal' }).run()
            }
            title="Chèn Khối Callout ghi chú/mẹo (hoặc gõ /callout)"
          >
            <Lightbulb size={13} />
            <span>Callout</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            onClick={() =>
              editor?.chain().focus().setCodeBlock({ language: 'python' }).run()
            }
            title="Chèn Khối Code tô màu cú pháp (hoặc gõ /code)"
          >
            <Code2 size={13} />
            <span>Code</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
            title="Chèn Bảng dữ liệu 3×3 (hoặc gõ /bang)"
          >
            <Table2 size={13} />
            <span>Bảng</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
            title="Chèn Danh sách Checklist (hoặc gõ /todo)"
          >
            <ListChecks size={13} />
            <span>Checklist</span>
          </button>
        </div>

        <div className="ed-toolbar-right">
          <span className={`ed-save-badge ed-save-badge--${saveState}`}>
            {saveState === 'saving' && (
              <>
                <Loader2 size={11} className="ed-spin" /> Đang lưu...
              </>
            )}
            {saveState === 'saved' && (
              <>
                <Check size={11} /> Đã lưu
              </>
            )}
            {saveState === 'error' && (
              <>
                <AlertTriangle size={11} /> Lỗi lưu
              </>
            )}
          </span>
          <button
            type="button"
            className={`ed-tool-chip ${showToc ? 'is-active' : ''}`}
            onClick={() => setShowToc((v) => !v)}
            title="Hiện / ẩn khung Mục lục"
          >
            <ListTree size={13} />
            <span>Mục lục</span>
          </button>
        </div>
      </div>

      {/* Thanh thao tác ngữ cảnh khi con trỏ đang nằm trong bảng */}
      {isInTable && editor && (
        <div className="ed-table-bar">
          <span className="ed-table-bar-label">Bảng:</span>
          <button
            type="button"
            className="ed-table-btn"
            onClick={() => editor.chain().focus().addRowAfter().run()}
          >
            <Plus size={12} /> Hàng
          </button>
          <button
            type="button"
            className="ed-table-btn"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            <Plus size={12} /> Cột
          </button>
          <button
            type="button"
            className="ed-table-btn"
            onClick={() => editor.chain().focus().deleteRow().run()}
          >
            Xóa hàng
          </button>
          <button
            type="button"
            className="ed-table-btn"
            onClick={() => editor.chain().focus().deleteColumn().run()}
          >
            Xóa cột
          </button>
          <button
            type="button"
            className="ed-table-btn danger"
            onClick={() => editor.chain().focus().deleteTable().run()}
          >
            <Trash2 size={12} /> Xóa bảng
          </button>
        </div>
      )}

      {notice && (
        <div className={`ed-notice ed-notice--${notice.type}`}>
          <AlertTriangle size={14} />
          <span>{notice.text}</span>
        </div>
      )}

      <div className={`ed-stage ${showToc ? 'with-toc' : 'no-toc'}`}>
        <div ref={scrollContainerRef} className="ed-scroll-pane">
          <div className="ed-canvas">
            <EditorContent editor={editor} />
          </div>
        </div>

        {showToc && (
          <div className="ed-toc-column">
            <TableOfContents
              editor={editor}
              scrollContainerRef={scrollContainerRef}
            />
          </div>
        )}
      </div>

      <EditorBubbleMenu
        editor={editor}
        onOpenInlineMath={(selectedText) =>
          setMathModal({
            mode: 'inline',
            initialLatex: selectedText,
          })
        }
      />

      <MathEditPopover
        state={mathModal}
        onClose={() => setMathModal(null)}
        onSave={handleSaveMath}
        onDelete={handleDeleteMath}
      />
    </div>
  );
}
