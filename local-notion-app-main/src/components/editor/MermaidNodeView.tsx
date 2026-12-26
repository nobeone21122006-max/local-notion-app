import React, { useEffect, useId, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Check, Copy, Eye, GitBranch, Pencil, Trash2 } from 'lucide-react';

const MERMAID_TEMPLATES: Array<{ label: string; code: string }> = [
  {
    label: 'Flowchart',
    code: `flowchart LR
  A[Đầu vào f(x)] --> B{Tuần hoàn 2L?}
  B -->|Có| C[Tính a0, an, bn]
  B -->|Không| D[Mở rộng tuần hoàn]
  C --> E[Chuỗi Fourier]`,
  },
  {
    label: 'Sequence',
    code: `sequenceDiagram
  User->>Editor: Gõ nội dung / LaTeX
  Editor->>Dexie: Lưu cục bộ (debounce)
  Dexie->>Firestore: Đồng bộ shard page_id`,
  },
  {
    label: 'Mindmap',
    code: `mindmap
  root((Giải tích 2))
    Chuỗi số
      Hội tụ
      Phân kỳ
    Chuỗi Fourier
      Điều kiện Dirichlet
      Hàm chẵn / lẻ`,
  },
  {
    label: 'State',
    code: `stateDiagram-v2
  [*] --> Nhap
  Nhap --> DangLuu: Autosave
  DangLuu --> DaLuu: Thành công
  DaLuu --> [*]`,
  },
];

let mermaidModulePromise: Promise<typeof import('mermaid')> | null = null;
function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid');
  }
  return mermaidModulePromise;
}

function getCurrentTheme(): 'dark' | 'default' {
  if (typeof document === 'undefined') return 'default';
  return document.documentElement.getAttribute('data-theme') === 'dark'
    ? 'dark'
    : 'default';
}

export function MermaidNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const code = String(node.attrs.code || MERMAID_TEMPLATES[0].code);
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  const [svgHtml, setSvgHtml] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mermaidTheme, setMermaidTheme] = useState<'dark' | 'default'>(getCurrentTheme);

  // Theo dõi đổi Light/Dark mode để render lại màu sơ đồ
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setMermaidTheme(getCurrentTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setDraft(code);
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    const source = (isEditing ? draft : code).trim();
    if (!source) {
      setSvgHtml('');
      setRenderError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    (async () => {
      try {
        const mod = await loadMermaid();
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: mermaidTheme,
          securityLevel: 'strict',
          fontFamily: 'Be Vietnam Pro, sans-serif',
        });
        const uniqueRenderId = `mmd_${rawId}_${Date.now().toString(36)}`;
        const { svg } = await mermaid.render(uniqueRenderId, source);
        if (!cancelled) {
          setSvgHtml(svg);
          setRenderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Cú pháp Mermaid chưa hợp lệ'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, draft, isEditing, mermaidTheme, rawId]);

  const handleSave = () => {
    updateAttributes({ code: draft });
    setIsEditing(false);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(isEditing ? draft : code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <NodeViewWrapper
      className={`ed-mermaid-card ${selected ? 'is-selected' : ''}`}
      contentEditable={false}
    >
      <div className="ed-mermaid-header">
        <span className="ed-mermaid-title">
          <GitBranch size={13} />
          <span>Sơ đồ Mermaid</span>
        </span>
        <div className="ed-mermaid-actions">
          <button
            type="button"
            className="ed-card-mini-btn"
            onClick={() => void handleCopy()}
            title="Sao chép mã Mermaid"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Đã chép' : 'Mã'}</span>
          </button>
          {isEditing ? (
            <button
              type="button"
              className="ed-card-mini-btn primary"
              onClick={handleSave}
            >
              <Eye size={12} />
              <span>Xem sơ đồ</span>
            </button>
          ) : (
            <button
              type="button"
              className="ed-card-mini-btn"
              onClick={() => setIsEditing(true)}
            >
              <Pencil size={12} />
              <span>Sửa mã</span>
            </button>
          )}
          <button
            type="button"
            className="ed-card-mini-btn danger"
            onClick={deleteNode}
            title="Xóa sơ đồ Mermaid"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {isEditing && (
        <div className="ed-mermaid-editor">
          <div className="ed-mermaid-templates">
            {MERMAID_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                className="ed-math-snippet-chip"
                onClick={() => setDraft(tpl.code)}
              >
                Mẫu {tpl.label}
              </button>
            ))}
          </div>
          <textarea
            className="ed-mermaid-textarea"
            rows={6}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSave();
              }
            }}
            spellCheck={false}
            placeholder="Nhập cú pháp Mermaid (flowchart, sequenceDiagram, mindmap...)"
          />
        </div>
      )}

      <div className="ed-mermaid-preview">
        {loading && !svgHtml && (
          <div className="ed-mermaid-status">Đang tải bộ dựng sơ đồ Mermaid...</div>
        )}
        {renderError && (
          <div className="ed-mermaid-error">Lỗi cú pháp Mermaid: {renderError}</div>
        )}
        {svgHtml && (
          <div
            className="ed-mermaid-svg"
            dangerouslySetInnerHTML={{ __html: svgHtml }}
          />
        )}
      </div>
    </NodeViewWrapper>
  );
}
