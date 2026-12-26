import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Node as PmNode } from '@tiptap/pm/model';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Code2,
  CreditCard,
  Download,
  FileCode2,
  FileText,
  GitBranch,
  Image as ImageIcon,
  KeyRound,
  Lightbulb,
  ListChecks,
  ListTree,
  Loader2,
  Lock,
  Plus,
  Radical,
  Table2,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { db, type Page, type TiptapDocJson } from '../db';
import type { LinkTarget } from '../utils/backlinks';
import {
  computeDocDigest,
  countWordsAndReadingTime,
  EMPTY_TIPTAP_DOC,
  extractLegacyGoogleDoc,
  extractTextFromTiptapNode,
  getJsonByteSize,
  isTiptapDocJson,
  MAX_PAGE_HARD_BYTES,
  MAX_PAGE_WARN_BYTES,
  resolveInitialTiptapDoc,
  sanitizeTiptapJson,
} from '../utils/tiptapContent';
import {
  decryptWithPrivacyKey,
  encryptWithPrivacyKey,
  getSessionPrivacyKey,
  PRIVACY_CONFIG_ID,
  resetPrivacyPinAndClearLocked,
  setupPrivacyPin,
  subscribePrivacyLock,
  unlockPrivacyPin,
} from '../utils/privacyCrypto';
import { exportPageToMarkdown } from '../utils/exportMarkdown';
import { exportPageToDocx } from '../utils/exportDocx';
import { createEditorExtensions } from './editor/tiptapExtensions';
import { EditorBubbleMenu } from './editor/EditorBubbleMenu';
import {
  MathEditPopover,
  type MathModalState,
} from './editor/MathEditPopover';
import { ImageInsertPopover } from './editor/ImageInsertPopover';
import { TableOfContents } from './editor/TableOfContents';
import { LegacyGoogleDocBanner } from './editor/LegacyGoogleDocBanner';

export interface SaveDocPayload {
  docJson: TiptapDocJson;
  wordCount: number;
  contentVersion: 'tiptap-v1';
}

export interface SaveEncryptedDocPayload {
  encryptedIv: string;
  encryptedBody: string;
  wordCount: number;
  contentVersion: 'tiptap-v1';
}

export interface ToggleLockPayload {
  isLocked: boolean;
  docJson?: TiptapDocJson;
  encryptedIv?: string;
  encryptedBody?: string;
  wordCount: number;
}

interface EditorProps {
  page: Page;
  pageTitle?: string;
  linkTargets?: LinkTarget[];
  theme: 'light' | 'dark';
  onSaveDoc: (pageId: number, payload: SaveDocPayload) => Promise<void>;
  onSaveEncryptedDoc: (
    pageId: number,
    payload: SaveEncryptedDocPayload
  ) => Promise<void>;
  onToggleLock: (pageId: number, payload: ToggleLockPayload) => Promise<void>;
  onDetachLegacyGoogleDoc?: (pageId: number) => Promise<void>;
  onStatsChange?: (stats: { wordCount: number; readingMinutes: number }) => void;
}

export function Editor({
  page,
  pageTitle,
  linkTargets = [],
  theme,
  onSaveDoc,
  onSaveEncryptedDoc,
  onToggleLock,
  onDetachLegacyGoogleDoc,
  onStatsChange,
}: EditorProps) {
  const pageId = page.id ?? 0;
  const legacyGoogleDoc = useMemo(() => extractLegacyGoogleDoc(page), [page]);

  const privacyConfig = useLiveQuery(() => db.vaultConfig.get(PRIVACY_CONFIG_ID));
  const [privacyKey, setPrivacyKey] = useState<CryptoKey | null>(() =>
    getSessionPrivacyKey()
  );

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [notice, setNotice] = useState<{ type: 'warn' | 'error'; text: string } | null>(null);
  const [mathModal, setMathModal] = useState<MathModalState | null>(null);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [showToc, setShowToc] = useState<boolean>(true);
  const [isInTable, setIsInTable] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);

  // Trạng thái E2EE (PIN & giải mã)
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Các ref chống xung đột useLiveQuery / Firestore / IME tiếng Việt / vòng lặp giải mã E2EE
  const onSaveDocRef = useRef(onSaveDoc);
  onSaveDocRef.current = onSaveDoc;

  const onSaveEncryptedDocRef = useRef(onSaveEncryptedDoc);
  onSaveEncryptedDocRef.current = onSaveEncryptedDoc;

  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  const linkTargetsRef = useRef<LinkTarget[]>(linkTargets);
  linkTargetsRef.current = linkTargets;

  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;

  const isLockedRef = useRef(Boolean(page.isLocked));
  isLockedRef.current = Boolean(page.isLocked);

  const privacyKeyRef = useRef<CryptoKey | null>(privacyKey);
  privacyKeyRef.current = privacyKey;

  const isComposingRef = useRef(false);
  const isFocusedRef = useRef(false);
  const dirtyPageIdRef = useRef<number | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<{
    pageId: number;
    isLocked: boolean;
    key: CryptoKey | null;
    docJson: TiptapDocJson;
    wordCount: number;
  } | null>(null);
  const saveSeqByPageRef = useRef(new Map<number, number>());
  const inFlightSavesByPageRef = useRef(new Map<number, number>());
  const inFlightSavePromiseRef = useRef<Promise<void> | null>(null);
  const lastSavedDigestRef = useRef<{ pageId: number; digest: string } | null>(null);
  const lastSavedCipherRef = useRef<{
    pageId: number;
    iv: string;
    ciphertext: string;
  } | null>(null);
  const loadedStateKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribePrivacyLock(() => {
      setPrivacyKey(getSessionPrivacyKey());
    });
  }, []);

  const bumpPageSaveSeq = useCallback((targetPageId: number) => {
    const next = (saveSeqByPageRef.current.get(targetPageId) ?? 0) + 1;
    saveSeqByPageRef.current.set(targetPageId, next);
    return next;
  }, []);

  const isPageSaveInFlight = useCallback((targetPageId: number) => {
    return (inFlightSavesByPageRef.current.get(targetPageId) ?? 0) > 0;
  }, []);

  const persistSave = useCallback(
    async (payload: {
      pageId: number;
      isLocked: boolean;
      key: CryptoKey | null;
      docJson: TiptapDocJson;
      wordCount: number;
    }) => {
      if (!payload.pageId) return;
      if (payload.isLocked && !payload.key) return;

      const seq = bumpPageSaveSeq(payload.pageId);
      const prevCount = inFlightSavesByPageRef.current.get(payload.pageId) ?? 0;
      inFlightSavesByPageRef.current.set(payload.pageId, prevCount + 1);
      setSaveState('saving');

      const run = (async () => {
        try {
          const { doc: sanitizedDoc, strippedBase64Count } = sanitizeTiptapJson(
            payload.docJson
          );

          if (strippedBase64Count > 0) {
            setNotice({
              type: 'warn',
              text: 'Đã tự động chặn dữ liệu ảnh base64 để tránh chạm giới hạn 1 MiB/document của Firestore.',
            });
          }

          if (payload.isLocked && payload.key) {
            const plainSerialized = JSON.stringify({ docJson: sanitizedDoc });
            const enc = await encryptWithPrivacyKey(payload.key, plainSerialized);
            if (saveSeqByPageRef.current.get(payload.pageId) !== seq) return;

            const bytes = getJsonByteSize(enc);
            if (bytes > MAX_PAGE_HARD_BYTES) {
              setSaveState('error');
              setNotice({
                type: 'error',
                text: `Bản mã hóa trang (${Math.round(bytes / 1024)} KB) vượt giới hạn an toàn Firestore (1 MiB). Hãy rút gọn hoặc tách sang trang con.`,
              });
              return;
            }
            if (bytes > MAX_PAGE_WARN_BYTES) {
              setNotice({
                type: 'warn',
                text: `Trang mã hóa khá dài (${Math.round(bytes / 1024)} KB / 950 KB).`,
              });
            } else if (strippedBase64Count === 0) {
              setNotice(null);
            }

            lastSavedCipherRef.current = {
              pageId: payload.pageId,
              iv: enc.iv,
              ciphertext: enc.ciphertext,
            };

            await onSaveEncryptedDocRef.current(payload.pageId, {
              encryptedIv: enc.iv,
              encryptedBody: enc.ciphertext,
              wordCount: payload.wordCount,
              contentVersion: 'tiptap-v1',
            });
          } else {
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

            if (bytes > MAX_PAGE_WARN_BYTES) {
              setNotice({
                type: 'warn',
                text: `Trang khá dài (${Math.round(bytes / 1024)} KB / 950 KB). Khuyến nghị tách bớt sang trang con để đồng bộ nhanh hơn.`,
              });
            } else if (strippedBase64Count === 0 && saveSeqByPageRef.current.get(payload.pageId) === seq) {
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
          }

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
      const locked = isLockedRef.current;
      const key = privacyKeyRef.current;
      if (locked && !key) return;

      dirtyPageIdRef.current = targetPageId;
      pendingSaveRef.current = {
        pageId: targetPageId,
        isLocked: locked,
        key: locked ? key : null,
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

  const handleOpenImageModal = useCallback(() => {
    setPendingImageFile(null);
    setImageModalOpen(true);
  }, []);

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        onClickInlineMath: handleClickInlineMath,
        onClickBlockMath: handleClickBlockMath,
        onOpenMathModal: handleOpenMathModal,
        onOpenImageModal: handleOpenImageModal,
        getLinkTargets: () => linkTargetsRef.current,
      }),
    [
      handleClickInlineMath,
      handleClickBlockMath,
      handleOpenMathModal,
      handleOpenImageModal,
    ]
  );

  const initialDoc = useMemo(
    () => (page.isLocked ? EMPTY_TIPTAP_DOC : resolveInitialTiptapDoc(page)),
    [page.id]
  );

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
          const imageFile = Array.from(files).find((f) =>
            f.type.startsWith('image/')
          );
          if (imageFile) {
            event.preventDefault();
            setPendingImageFile(imageFile);
            setImageModalOpen(true);
            return true;
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          const imageFile = Array.from(files).find((f) =>
            f.type.startsWith('image/')
          );
          if (imageFile) {
            event.preventDefault();
            setPendingImageFile(imageFile);
            setImageModalOpen(true);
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
      if (isLockedRef.current && !privacyKeyRef.current) return;
      const json = ed.getJSON() as TiptapDocJson;
      const plain = extractTextFromTiptapNode(json);
      const stats = countWordsAndReadingTime(plain);
      onStatsChangeRef.current?.(stats);
      setIsInTable(ed.isActive('table'));
      scheduleDocSave(pageIdRef.current, json, stats.wordCount, false);
    },
  });

  // Lắng nghe IME tiếng Việt trực tiếp trên ProseMirror DOM
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom;

    const onCompositionStart = () => {
      isComposingRef.current = true;
    };
    const onCompositionEnd = () => {
      isComposingRef.current = false;
      if (isLockedRef.current && !privacyKeyRef.current) return;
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

  // Đồng bộ nội dung & giải mã E2EE (tuyệt đối không ghi đè khi đang gõ/IME/tự lưu)
  useEffect(() => {
    if (!editor || editor.isDestroyed || !pageId) return;
    let cancelled = false;
    setDecryptError(null);

    const stateKey = `${pageId}:${Boolean(page.isLocked)}:${Boolean(privacyKey)}`;
    const isFreshLoad = loadedStateKeyRef.current !== stateKey;
    const isBusy =
      isFocusedRef.current ||
      isComposingRef.current ||
      editor.view.composing ||
      dirtyPageIdRef.current === pageId ||
      pendingSaveRef.current?.pageId === pageId ||
      isPageSaveInFlight(pageId);

    // Trường hợp 1: Trang KHÔNG khóa E2EE
    if (!page.isLocked) {
      const incomingDoc = resolveInitialTiptapDoc(page);
      const incomingDigest = computeDocDigest(incomingDoc);

      if (isFreshLoad) {
        void flushPendingSave();
        loadedStateKeyRef.current = stateKey;
        dirtyPageIdRef.current = null;
        isComposingRef.current = false;
        setIsDecrypting(false);
        setSaveState('idle');
        setNotice(null);

        const currentDigest = computeDocDigest(editor.getJSON() as TiptapDocJson);
        if (currentDigest !== incomingDigest) {
          editor.commands.setContent(incomingDoc, { emitUpdate: false });
        }
        lastSavedDigestRef.current = { pageId, digest: incomingDigest };
        onStatsChangeRef.current?.(
          countWordsAndReadingTime(extractTextFromTiptapNode(incomingDoc))
        );
        return;
      }

      if (
        lastSavedDigestRef.current?.pageId === pageId &&
        lastSavedDigestRef.current.digest === incomingDigest
      ) {
        return;
      }
      if (isBusy) return;

      editor.commands.setContent(incomingDoc, { emitUpdate: false });
      lastSavedDigestRef.current = { pageId, digest: incomingDigest };
      onStatsChangeRef.current?.(
        countWordsAndReadingTime(extractTextFromTiptapNode(incomingDoc))
      );
      return;
    }

    // Trường hợp 2: Trang ĐÃ KHÓA nhưng chưa mở khóa PIN trong phiên
    if (!privacyKey || !page.encryptedIv || !page.encryptedBody) {
      loadedStateKeyRef.current = stateKey;
      setIsDecrypting(false);
      editor.commands.setContent(EMPTY_TIPTAP_DOC, { emitUpdate: false });
      onStatsChangeRef.current?.({ wordCount: 0, readingMinutes: 0 });
      return;
    }

    // Bỏ qua giải mã lại nếu chính là ciphertext client vừa tự mã hóa & lưu
    const lastCipher = lastSavedCipherRef.current;
    if (
      lastCipher &&
      lastCipher.pageId === pageId &&
      lastCipher.iv === page.encryptedIv &&
      lastCipher.ciphertext === page.encryptedBody
    ) {
      loadedStateKeyRef.current = stateKey;
      setIsDecrypting(false);
      return;
    }

    if (!isFreshLoad && isBusy) {
      return;
    }

    loadedStateKeyRef.current = stateKey;
    setIsDecrypting(true);

    (async () => {
      try {
        const plain = await decryptWithPrivacyKey(
          privacyKey,
          page.encryptedIv!,
          page.encryptedBody!
        );
        const parsed = JSON.parse(plain) as { docJson?: TiptapDocJson };
        const nextDoc = isTiptapDocJson(parsed?.docJson)
          ? parsed.docJson
          : EMPTY_TIPTAP_DOC;
        if (!cancelled && !editor.isDestroyed) {
          editor.commands.setContent(nextDoc, { emitUpdate: false });
          lastSavedDigestRef.current = {
            pageId,
            digest: computeDocDigest(nextDoc),
          };
          onStatsChangeRef.current?.(
            countWordsAndReadingTime(extractTextFromTiptapNode(nextDoc))
          );
        }
      } catch {
        if (!cancelled) {
          setDecryptError(
            'Không giải mã được trang này (có thể được mã hóa bằng mã PIN cũ).'
          );
        }
      } finally {
        if (!cancelled) {
          setIsDecrypting(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    editor,
    pageId,
    page.isLocked,
    page.docJson,
    page.content,
    page.encryptedIv,
    page.encryptedBody,
    page.updatedAt,
    privacyKey,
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

  // Đóng menu Xuất khi click ra ngoài
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDocClick = () => setExportMenuOpen(false);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [exportMenuOpen]);

  const handleTogglePageLock = async () => {
    if (!editor || editor.isDestroyed || !pageId) return;
    setPinError(null);
    setNotice(null);

    if (!privacyConfig || !privacyKey) {
      setShowPinModal(true);
      return;
    }

    if (page.isLocked && (decryptError || isDecrypting)) {
      setNotice({
        type: 'error',
        text: decryptError
          ? 'Không thể gỡ khóa trang đang lỗi giải mã.'
          : 'Đang giải mã nội dung, vui lòng đợi giây lát.',
      });
      return;
    }

    await flushPendingSave();
    bumpPageSaveSeq(pageId);

    const { doc: currentDoc } = sanitizeTiptapJson(
      editor.getJSON() as TiptapDocJson
    );
    const { wordCount } = countWordsAndReadingTime(
      extractTextFromTiptapNode(currentDoc)
    );

    try {
      if (page.isLocked) {
        lastSavedCipherRef.current = null;
        lastSavedDigestRef.current = {
          pageId,
          digest: computeDocDigest(currentDoc),
        };
        loadedStateKeyRef.current = `${pageId}:false:${Boolean(privacyKey)}`;
        dirtyPageIdRef.current = null;
        await onToggleLock(pageId, {
          isLocked: false,
          docJson: currentDoc,
          wordCount,
        });
      } else {
        const enc = await encryptWithPrivacyKey(
          privacyKey,
          JSON.stringify({ docJson: currentDoc })
        );
        lastSavedCipherRef.current = {
          pageId,
          iv: enc.iv,
          ciphertext: enc.ciphertext,
        };
        loadedStateKeyRef.current = `${pageId}:true:${Boolean(privacyKey)}`;
        dirtyPageIdRef.current = null;
        await onToggleLock(pageId, {
          isLocked: true,
          encryptedIv: enc.iv,
          encryptedBody: enc.ciphertext,
          wordCount,
        });
      }
      setSaveState('saved');
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? `Không thể đổi trạng thái khóa E2EE: ${err.message}`
            : 'Không thể đổi trạng thái khóa E2EE.',
      });
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    try {
      if (!privacyConfig) {
        if (pinInput !== pinConfirm) {
          setPinError('Mã PIN xác nhận không khớp.');
          return;
        }
        await setupPrivacyPin(pinInput);
      } else {
        await unlockPrivacyPin(pinInput);
      }
      setPinInput('');
      setPinConfirm('');
      setShowPinModal(false);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Lỗi xác thực mã PIN.');
    }
  };

  const handleResetPin = async () => {
    const ok = window.confirm(
      'Đặt lại mã PIN sẽ xóa nội dung của tất cả bài nhật ký, ghi chú CRM và trang tài liệu đang khóa bằng PIN cũ (không thể khôi phục vì mã hóa E2EE). Tiếp tục?'
    );
    if (!ok) return;
    pendingSaveRef.current = null;
    lastSavedCipherRef.current = null;
    await resetPrivacyPinAndClearLocked();
    setPinInput('');
    setPinConfirm('');
    setPinError(null);
    setShowPinModal(false);
  };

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

  const handleInsertImage = (attrs: { src: string; alt?: string; title?: string }) => {
    if (!editor || editor.isDestroyed) return;
    editor.chain().focus().setImage(attrs).run();
    setPendingImageFile(null);
  };

  const handleExport = (format: 'md' | 'docx') => {
    setExportMenuOpen(false);
    if (!editor || editor.isDestroyed) return;
    const liveDoc = editor.getJSON() as TiptapDocJson;
    if (format === 'md') {
      exportPageToMarkdown(page, pageTitle, liveDoc);
    } else {
      exportPageToDocx(page, pageTitle, liveDoc);
    }
  };

  const isLockedView = Boolean(page.isLocked && !privacyKey);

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

      {/* Thanh công cụ chèn nhanh khối + E2EE + Xuất + Mục lục */}
      <div className="ed-toolbar">
        <div className="ed-toolbar-left">
          <button
            type="button"
            className="ed-tool-chip"
            disabled={isLockedView}
            onClick={() => handleOpenMathModal('block')}
            title="Chèn Khối Toán học KaTeX (hoặc gõ /toan)"
          >
            <Radical size={13} />
            <span>KaTeX</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            disabled={isLockedView}
            onClick={() => editor?.chain().focus().setDetails().run()}
            title="Chèn Danh sách Toggle đóng/mở (hoặc gõ /toggle)"
          >
            <ChevronRight size={13} />
            <span>Toggle</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            disabled={isLockedView}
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
            disabled={isLockedView}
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
            disabled={isLockedView}
            onClick={() => editor?.chain().focus().insertFlashcard().run()}
            title="Chèn Thẻ Flashcard ôn tập (hoặc gõ /flashcard)"
          >
            <CreditCard size={13} />
            <span>Flashcard</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            disabled={isLockedView}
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
            disabled={isLockedView}
            onClick={() => editor?.chain().focus().insertMermaid().run()}
            title="Chèn Sơ đồ Mermaid (hoặc gõ /mermaid)"
          >
            <GitBranch size={13} />
            <span>Mermaid</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            disabled={isLockedView}
            onClick={handleOpenImageModal}
            title="Chèn Hình ảnh qua Google Drive / URL HTTPS (hoặc gõ /anh)"
          >
            <ImageIcon size={13} />
            <span>Ảnh</span>
          </button>
          <button
            type="button"
            className="ed-tool-chip"
            disabled={isLockedView}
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
            className={`ed-tool-chip ${page.isLocked ? 'is-locked' : ''}`}
            onClick={() => void handleTogglePageLock()}
            title={
              page.isLocked
                ? 'Trang đang mã hóa E2EE — bấm để gỡ khóa'
                : 'Khóa mã hóa đầu-cuối (E2EE) trang này bằng mã PIN riêng tư'
            }
          >
            {page.isLocked ? <Lock size={13} /> : <Unlock size={13} />}
            <span>{page.isLocked ? 'Đã khóa' : 'Khóa E2EE'}</span>
          </button>

          {!isLockedView && (
            <div
              className="ed-export-wrap"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className={`ed-tool-chip ${exportMenuOpen ? 'is-active' : ''}`}
                onClick={() => setExportMenuOpen((v) => !v)}
                title="Xuất tài liệu ra Markdown (.md) hoặc Word (.docx)"
              >
                <Download size={13} />
                <span>Xuất</span>
              </button>
              {exportMenuOpen && (
                <div className="ed-export-menu">
                  <button
                    type="button"
                    className="ed-export-item"
                    onClick={() => handleExport('md')}
                  >
                    <FileCode2 size={14} />
                    <span>Xuất Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    className="ed-export-item"
                    onClick={() => handleExport('docx')}
                  >
                    <FileText size={14} />
                    <span>Xuất Word (.docx)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {!isLockedView && (
            <button
              type="button"
              className={`ed-tool-chip ${showToc ? 'is-active' : ''}`}
              onClick={() => setShowToc((v) => !v)}
              title="Hiện / ẩn khung Mục lục"
            >
              <ListTree size={13} />
              <span>Mục lục</span>
            </button>
          )}
        </div>
      </div>

      {/* Thanh thao tác ngữ cảnh khi con trỏ đang nằm trong bảng */}
      {!isLockedView && isInTable && editor && (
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

      {(notice || decryptError) && (
        <div className={`ed-notice ed-notice--${decryptError ? 'error' : notice?.type}`}>
          <AlertTriangle size={14} />
          <span>{decryptError || notice?.text}</span>
        </div>
      )}

      {isLockedView ? (
        <div className="ed-locked-screen">
          <div className="ed-locked-card">
            <div className="ed-locked-icon">
              <Lock size={24} />
            </div>
            <h3>Trang này được bảo vệ bằng mã hóa E2EE</h3>
            <p>
              Nhập mã PIN riêng tư (dùng chung với Nhật ký &amp; CRM) để giải mã nội dung trong phiên làm việc hiện tại.
            </p>
            <button
              type="button"
              className="ed-btn-primary"
              onClick={() => {
                setPinError(null);
                setShowPinModal(true);
              }}
            >
              <KeyRound size={14} /> Mở khóa bằng mã PIN
            </button>
          </div>
        </div>
      ) : (
        <div className={`ed-stage ${showToc ? 'with-toc' : 'no-toc'}`}>
          <div ref={scrollContainerRef} className="ed-scroll-pane">
            {isDecrypting ? (
              <div className="ed-decrypting-hint">
                <Loader2 size={16} className="ed-spin" /> Đang giải mã nội dung...
              </div>
            ) : (
              <div className="ed-canvas">
                <EditorContent editor={editor} />
              </div>
            )}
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
      )}

      {!isLockedView && (
        <EditorBubbleMenu
          editor={editor}
          onOpenInlineMath={(selectedText) =>
            setMathModal({
              mode: 'inline',
              initialLatex: selectedText,
            })
          }
        />
      )}

      <MathEditPopover
        state={mathModal}
        onClose={() => setMathModal(null)}
        onSave={handleSaveMath}
        onDelete={handleDeleteMath}
      />

      <ImageInsertPopover
        isOpen={imageModalOpen}
        initialFile={pendingImageFile}
        onClose={() => {
          setImageModalOpen(false);
          setPendingImageFile(null);
        }}
        onInsert={handleInsertImage}
      />

      {showPinModal && (
        <div
          className="ed-math-modal-backdrop"
          onClick={() => setShowPinModal(false)}
        >
          <form
            className="ed-math-modal ed-pin-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handlePinSubmit(e)}
          >
            <div className="ed-math-modal-head">
              <span className="ed-math-modal-title">
                <KeyRound size={15} />
                {privacyConfig ? 'Mở khóa mã PIN riêng tư' : 'Thiết lập mã PIN riêng tư (E2EE)'}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowPinModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <p className="ed-image-hint">
              {privacyConfig
                ? 'Nhập mã PIN đã cài đặt (dùng chung cho Nhật ký, CRM và Tài liệu khóa E2EE).'
                : 'Tạo mã PIN ít nhất 4 ký tự để mã hóa AES-GCM 256-bit ngay trên thiết bị.'}
            </p>

            <div className="ed-flashcard-field">
              <label>Mã PIN</label>
              <input
                type="password"
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Nhập mã PIN..."
              />
            </div>

            {!privacyConfig && (
              <div className="ed-flashcard-field">
                <label>Xác nhận mã PIN</label>
                <input
                  type="password"
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value)}
                  placeholder="Nhập lại mã PIN..."
                />
              </div>
            )}

            {pinError && <div className="ed-math-preview-err">{pinError}</div>}

            <div className="ed-math-modal-footer">
              {privacyConfig ? (
                <button
                  type="button"
                  className="ed-btn-danger"
                  onClick={() => void handleResetPin()}
                >
                  Quên PIN (Đặt lại)
                </button>
              ) : (
                <span />
              )}
              <div className="ed-math-footer-right">
                <button
                  type="button"
                  className="ed-btn-ghost"
                  onClick={() => setShowPinModal(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="ed-btn-primary">
                  <Check size={13} /> {privacyConfig ? 'Mở khóa' : 'Lưu PIN'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
