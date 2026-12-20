
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  FileText,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ExternalLink,
  Maximize2,
  Minimize2,
  RotateCw,
  Eye,
  Pencil,
  FolderOpen,
  ArrowLeft,
  Plus,
  X,
} from 'lucide-react';
import {
  clearStoredGoogleToken,
  ensureGoogleToken,
  getStoredGoogleToken,
} from '../services/googleAuth';
import {
  createGoogleDoc,
  getGoogleDocName,
  GoogleDocItem,
  listGoogleDocs,
} from '../services/googleDocsService';

interface EmbeddedGoogleDoc {
  docId: string;
  title: string;
  url: string;
  mode: 'edit' | 'preview';
}

interface EditorProps {
  initialContent?: any[];
  onChange: (content: any[]) => void;
  onTitleChange?: (title: string) => void;
  theme: 'light' | 'dark';
}

function extractGoogleDoc(content?: any[]): EmbeddedGoogleDoc | null {
  if (!Array.isArray(content)) return null;
  const found = content.find(
    (b) => b && typeof b === 'object' && b.type === 'googleDoc' && b.props?.docId
  );
  if (!found) return null;
  const docId = String(found.props.docId);
  return {
    docId,
    title: String(found.props.title || 'Google Docs'),
    url: String(
      found.props.url || `https://docs.google.com/document/d/${docId}/edit`
    ),
    mode: found.props.mode === 'preview' ? 'preview' : 'edit',
  };
}

function toStoredBlocks(doc: EmbeddedGoogleDoc | null): any[] {
  if (!doc) return [];
  return [
    {
      type: 'googleDoc',
      props: {
        docId: doc.docId,
        title: doc.title,
        url: doc.url,
        mode: doc.mode,
      },
    },
  ];
}

function parseGoogleDocUrl(rawUrl: string): EmbeddedGoogleDoc | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.hostname !== 'docs.google.com') return null;
    const match = parsed.pathname.match(/^\/document\/d\/([a-zA-Z0-9_-]+)/);
    if (!match) return null;
    const docId = match[1];
    return {
      docId,
      title: 'Google Docs',
      url: `https://docs.google.com/document/d/${docId}/edit`,
      mode: 'edit',
    };
  } catch {
    return null;
  }
}

export function Editor({
  initialContent,
  onChange,
  onTitleChange,
  theme,
}: EditorProps) {
  const initialDoc = extractGoogleDoc(initialContent);
  const [doc, setDoc] = useState<EmbeddedGoogleDoc | null>(initialDoc);
  const [isPicking, setIsPicking] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // State cho giao diện chọn / tạo mới trực tiếp trong web
  const [docs, setDocs] = useState<GoogleDocItem[]>([]);
  const [search, setSearch] = useState('');
  const [directUrl, setDirectUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(Boolean(getStoredGoogleToken()));

  // State tạo Google Docs mới ngay trong web
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onTitleChangeRef = useRef(onTitleChange);
  onTitleChangeRef.current = onTitleChange;

  // Đồng bộ nếu dữ liệu từ Firestore cập nhật cho trang hiện tại
  const initialDocId = initialDoc?.docId ?? null;
  const initialDocMode = initialDoc?.mode ?? null;
  const initialDocTitle = initialDoc?.title ?? null;
  useEffect(() => {
    const next = extractGoogleDoc(initialContent);
    setDoc((prev) => {
      if (
        prev?.docId === next?.docId &&
        prev?.mode === next?.mode &&
        prev?.title === next?.title
      ) {
        return prev;
      }
      return next;
    });
    setIsPicking(false);
    setShowCreateForm(false);
  }, [initialDocId, initialDocMode, initialDocTitle]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const commitDoc = useCallback(
    (nextDoc: EmbeddedGoogleDoc, syncPageTitle = false) => {
      setDoc(nextDoc);
      setIsPicking(false);
      setShowCreateForm(false);
      setError(null);
      setDirectUrl('');
      setNewDocTitle('');
      onChangeRef.current(toStoredBlocks(nextDoc));
      if (syncPageTitle && nextDoc.title) {
        onTitleChangeRef.current?.(nextDoc.title);
      }
    },
    []
  );

  const commitDocFromUrl = useCallback(
    async (parsed: EmbeddedGoogleDoc) => {
      commitDoc(parsed, false);
      const token = getStoredGoogleToken();
      if (!token) return;
      const realName = await getGoogleDocName(token, parsed.docId);
      if (realName) {
        const updated: EmbeddedGoogleDoc = { ...parsed, title: realName };
        setDoc((prev) => (prev?.docId === parsed.docId ? updated : prev));
        onChangeRef.current(toStoredBlocks(updated));
        onTitleChangeRef.current?.(realName);
      }
    },
    [commitDoc]
  );

  const loadDocs = useCallback(async (queryText = '') => {
    setLoading(true);
    setError(null);
    try {
      const token = await ensureGoogleToken();
      setConnected(true);
      const items = await listGoogleDocs(token, queryText);
      setDocs(items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể kết nối Google Drive'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleCreateNewGoogleDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingDoc(true);
    setError(null);
    try {
      const token = await ensureGoogleToken();
      setConnected(true);
      const defaultName = `Tài liệu mới (${new Date().toLocaleDateString('vi-VN')})`;
      const created = await createGoogleDoc(
        token,
        newDocTitle.trim() || defaultName
      );
      commitDoc(
        {
          docId: created.id,
          title: created.name,
          url: `https://docs.google.com/document/d/${created.id}/edit`,
          mode: 'edit',
        },
        true
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'PERMISSION_REQUIRED') {
        clearStoredGoogleToken();
        setConnected(false);
        setError(
          'Phiên đăng nhập chưa có quyền tạo file trên Drive. Hãy bấm "Tạo & mở trong web" thêm lần nữa và tick chọn đầy đủ quyền trên cửa sổ Google.'
        );
      } else {
        setError(
          err instanceof Error ? err.message : 'Không thể tạo Google Docs mới'
        );
      }
    } finally {
      setCreatingDoc(false);
    }
  };

  const showPickerView = !doc || isPicking;

  // Tự tải danh sách Drive khi mở trang trống (nếu đã đăng nhập Google trong phiên)
  useEffect(() => {
    if (showPickerView && getStoredGoogleToken()) {
      void loadDocs();
    }
  }, [showPickerView, loadDocs]);

  // Dán link Google Docs hợp lệ là tự động nhúng luôn
  const handleUrlInputChange = (value: string) => {
    setDirectUrl(value);
    setError(null);
    const parsed = parseGoogleDocUrl(value);
    if (parsed) {
      void commitDocFromUrl(parsed);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseGoogleDocUrl(directUrl);
    if (!parsed) {
      setError(
        'Link Google Docs không hợp lệ (cần có dạng https://docs.google.com/document/d/...).'
      );
      return;
    }
    void commitDocFromUrl(parsed);
  };

  const handleToggleMode = () => {
    if (!doc) return;
    commitDoc(
      {
        ...doc,
        mode: doc.mode === 'edit' ? 'preview' : 'edit',
      },
      false
    );
  };

  const isDark = theme === 'dark';
  const borderCol = isDark ? '#3a332a' : '#e5dcc8';
  const surfaceBg = isDark ? '#26221d' : '#ffffff';
  const subtleBg = isDark ? '#302a23' : '#faf6ec';
  const textMain = isDark ? '#ece6db' : '#2c2620';
  const textSub = isDark ? '#a69c8d' : '#7c7162';

  const actionBtnStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '5px 10px',
    fontSize: 12,
    borderRadius: 8,
    border: `1px solid ${borderCol}`,
    backgroundColor: surfaceBg,
    color: textMain,
    cursor: 'pointer',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
  };

  // Giao diện mặc định khi trang chưa gắn file (hoặc khi bấm "Đổi file")
  if (showPickerView) {
    return (
      <div className="editor-wrapper">
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            width: '100%',
            boxSizing: 'border-box',
            borderRadius: 14,
            border: `1px solid ${borderCol}`,
            backgroundColor: surfaceBg,
            color: textMain,
            padding: 18,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
              <FileText size={17} color="#2563eb" />
              <span>Chọn hoặc tạo Google Docs mới (hiển thị trực tiếp trong web)</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm((v) => !v);
                  setError(null);
                }}
                style={{
                  ...actionBtnStyle,
                  backgroundColor: '#2563eb',
                  borderColor: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 600,
                }}
                title="Tạo file Google Docs mới trên Drive và nhúng thẳng vào trang này"
              >
                <Plus size={14} />
                Tạo Docs mới
              </button>

              {doc && isPicking && (
                <button
                  type="button"
                  style={actionBtnStyle}
                  onClick={() => setIsPicking(false)}
                >
                  <ArrowLeft size={13} />
                  Quay lại
                </button>
              )}
            </div>
          </div>

          {/* Thanh tạo Google Docs mới trực tiếp ngay trong web */}
          {showCreateForm && (
            <form
              onSubmit={(e) => void handleCreateNewGoogleDoc(e)}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                padding: 12,
                marginBottom: 14,
                borderRadius: 10,
                border: '1px solid #93c5fd',
                backgroundColor: isDark ? 'rgba(37, 99, 235, 0.14)' : '#eff6ff',
              }}
            >
              <input
                type="text"
                autoFocus
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                disabled={creatingDoc}
                placeholder="Nhập tên tài liệu mới (bỏ trống sẽ tự đặt theo ngày)..."
                style={{
                  flex: 1,
                  minWidth: 200,
                  boxSizing: 'border-box',
                  padding: '8px 10px',
                  fontSize: 13,
                  borderRadius: 8,
                  border: `1px solid ${borderCol}`,
                  backgroundColor: surfaceBg,
                  color: textMain,
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                disabled={creatingDoc}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderRadius: 8,
                  border: 'none',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  cursor: creatingDoc ? 'wait' : 'pointer',
                  opacity: creatingDoc ? 0.7 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {creatingDoc ? <Loader2 size={14} /> : <Plus size={14} />}
                {creatingDoc ? 'Đang tạo...' : 'Tạo & mở trong web'}
              </button>
              <button
                type="button"
                disabled={creatingDoc}
                onClick={() => setShowCreateForm(false)}
                style={{
                  padding: 7,
                  borderRadius: 8,
                  border: `1px solid ${borderCol}`,
                  backgroundColor: surfaceBg,
                  color: textSub,
                  cursor: 'pointer',
                  display: 'flex',
                }}
                title="Đóng"
              >
                <X size={14} />
              </button>
            </form>
          )}

          {/* Dán link Google Docs -> tự động nhúng ngay */}
          <form
            onSubmit={handleUrlSubmit}
            style={{ display: 'flex', gap: 8, marginBottom: 16 }}
          >
            <div style={{ position: 'relative', flex: 1 }}>
              <Link2
                size={15}
                color={textSub}
                style={{ position: 'absolute', left: 10, top: 10, pointerEvents: 'none' }}
              />
              <input
                type="text"
                value={directUrl}
                onChange={(e) => handleUrlInputChange(e.target.value)}
                placeholder="Dán link Google Docs vào đây để tự động nhúng ngay..."
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '8px 10px 8px 32px',
                  fontSize: 13,
                  borderRadius: 8,
                  border: `1px solid ${borderCol}`,
                  backgroundColor: subtleBg,
                  color: textMain,
                  outline: 'none',
                }}
              />
            </div>
            <button
              type="submit"
              style={{
                padding: '8px 14px',
                fontSize: 13,
                fontWeight: 500,
                borderRadius: 8,
                border: `1px solid ${borderCol}`,
                backgroundColor: subtleBg,
                color: textMain,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Nhúng
            </button>
          </form>

          <div style={{ borderTop: `1px solid ${borderCol}`, paddingTop: 14 }}>
            <div style={{ fontSize: 12, color: textSub, marginBottom: 10, fontWeight: 500 }}>
              Hoặc chọn trực tiếp từ Google Drive:
            </div>

            {!connected ? (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <p style={{ fontSize: 13, color: textSub, marginBottom: 14 }}>
                  Đăng nhập Google một lần để xem danh sách và tạo mới tài liệu Google Docs ngay trong web.
                </p>
                <button
                  type="button"
                  onClick={() => void loadDocs()}
                  disabled={loading}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 16px',
                    fontSize: 13,
                    fontWeight: 500,
                    borderRadius: 8,
                    border: 'none',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    cursor: loading ? 'wait' : 'pointer',
                    opacity: loading ? 0.7 : 1,
                  }}
                >
                  {loading && <Loader2 size={15} />}
                  Kết nối Google Drive
                </button>
              </div>
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadDocs(search);
                  }}
                  style={{ display: 'flex', gap: 8, marginBottom: 10 }}
                >
                  <div style={{ position: 'relative', flex: 1 }}>
                    <Search
                      size={15}
                      color={textSub}
                      style={{ position: 'absolute', left: 10, top: 10, pointerEvents: 'none' }}
                    />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Tìm tên file Google Docs..."
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '8px 10px 8px 32px',
                        fontSize: 13,
                        borderRadius: 8,
                        border: `1px solid ${borderCol}`,
                        backgroundColor: subtleBg,
                        color: textMain,
                        outline: 'none',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    title="Làm mới danh sách"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${borderCol}`,
                      backgroundColor: subtleBg,
                      color: textMain,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <RefreshCw size={15} />
                  </button>
                </form>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  {loading && docs.length === 0 && (
                    <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: textSub }}>
                      Đang tải danh sách từ Google Drive...
                    </div>
                  )}

                  {!loading && docs.length === 0 && (
                    <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: textSub }}>
                      Không tìm thấy file Google Docs nào.
                    </div>
                  )}

                  {docs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        commitDoc(
                          {
                            docId: item.id,
                            title: item.name,
                            url: `https://docs.google.com/document/d/${item.id}/edit`,
                            mode: 'edit',
                          },
                          true
                        )
                      }
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: `1px solid ${borderCol}`,
                        backgroundColor: subtleBg,
                        color: textMain,
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13.5,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.name}
                      </div>
                      <div style={{ fontSize: 11.5, color: textSub, marginTop: 2 }}>
                        Sửa lần cuối: {new Date(item.modifiedTime).toLocaleString('vi-VN')}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {error && (
            <div
              style={{
                marginTop: 12,
                padding: '8px 10px',
                borderRadius: 8,
                fontSize: 12,
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#fef2f2',
                color: isDark ? '#f87171' : '#dc2626',
              }}
            >
              {error}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Giao diện nhúng nguyên trang Google Docs phủ vừa khít khung trang
  const iframeSrc =
    doc.mode === 'edit'
      ? `https://docs.google.com/document/d/${encodeURIComponent(doc.docId)}/edit`
      : `https://docs.google.com/document/d/${encodeURIComponent(doc.docId)}/preview`;

  const containerStyle: React.CSSProperties = isFullscreen
    ? {
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#ffffff',
      }
    : {
        width: '100%',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 14,
        overflow: 'hidden',
        border: `1px solid ${borderCol}`,
        backgroundColor: '#ffffff',
      };

  return (
    <div className="editor-wrapper">
      <div className="gdocs-embed-shell" style={containerStyle}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '7px 12px',
            backgroundColor: subtleBg,
            borderBottom: `1px solid ${borderCol}`,
            color: textMain,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              minWidth: 0,
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <FileText size={15} color="#2563eb" style={{ flexShrink: 0 }} />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {doc.title}
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              style={actionBtnStyle}
              onClick={handleToggleMode}
              title="Chuyển giữa chế độ chỉnh sửa đầy đủ và chế độ xem gọn"
            >
              {doc.mode === 'edit' ? <Eye size={13} /> : <Pencil size={13} />}
              {doc.mode === 'edit' ? 'Xem gọn' : 'Chỉnh sửa'}
            </button>

            <button
              type="button"
              style={actionBtnStyle}
              onClick={() => setReloadKey((k) => k + 1)}
              title="Tải lại khung Google Docs"
            >
              <RotateCw size={13} />
            </button>

            <button
              type="button"
              style={{
                ...actionBtnStyle,
                backgroundColor: isFullscreen ? '#2563eb' : surfaceBg,
                color: isFullscreen ? '#ffffff' : textMain,
                borderColor: isFullscreen ? '#2563eb' : borderCol,
              }}
              onClick={() => setIsFullscreen((v) => !v)}
              title="Phóng to toàn màn hình"
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              {isFullscreen ? 'Thu gọn (Esc)' : 'Toàn màn hình'}
            </button>

            <a
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              style={actionBtnStyle}
              title="Mở tài liệu ở tab mới"
            >
              <ExternalLink size={13} />
              Tab mới
            </a>

            {!isFullscreen && (
              <button
                type="button"
                style={actionBtnStyle}
                onClick={() => setIsPicking(true)}
                title="Đổi hoặc tạo tài liệu Google Docs khác"
              >
                <FolderOpen size={13} />
                Đổi file
              </button>
            )}
          </div>
        </div>

        <iframe
          key={`${doc.docId}-${doc.mode}-${reloadKey}`}
          src={iframeSrc}
          title={doc.title}
          allow="clipboard-read; clipboard-write"
          style={{
            width: '100%',
            flex: 1,
            minHeight: 0,
            border: 'none',
            display: 'block',
            backgroundColor: '#ffffff',
          }}
        />
      </div>
    </div>
  );
}
