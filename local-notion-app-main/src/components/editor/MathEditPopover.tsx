import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { Check, Sigma, Trash2, X } from 'lucide-react';

export interface MathModalState {
  mode: 'block' | 'inline';
  initialLatex: string;
  /** undefined = chèn mới tại con trỏ hiện tại; number = cập nhật node tại vị trí pos */
  pos?: number;
}

interface MathEditPopoverProps {
  state: MathModalState | null;
  onClose: () => void;
  onSave: (latex: string, state: MathModalState) => void;
  onDelete?: (state: MathModalState) => void;
}

const MATH_SNIPPETS: Array<{ label: string; snippet: string }> = [
  { label: 'Phân số', snippet: '\\frac{a}{b}' },
  { label: 'Tổng Σ', snippet: '\\sum_{n=1}^{\\infty} a_n' },
  { label: 'Tích phân ∫', snippet: '\\int_{-L}^{L} f(x)\\,dx' },
  { label: 'Căn bậc 2', snippet: '\\sqrt{x^2 + y^2}' },
  { label: 'Giới hạn', snippet: '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1' },
  { label: 'Fourier', snippet: 'f(x) = \\frac{a_0}{2} + \\sum_{n=1}^{\\infty} \\left(a_n \\cos\\frac{n\\pi x}{L} + b_n \\sin\\frac{n\\pi x}{L}\\right)' },
  { label: 'Ma trận', snippet: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
];

export function MathEditPopover({
  state,
  onClose,
  onSave,
  onDelete,
}: MathEditPopoverProps) {
  const [latex, setLatex] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!state) return;
    setLatex(state.initialLatex);
    const id = window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 20);
    return () => window.clearTimeout(id);
  }, [state]);

  const preview = useMemo(() => {
    const trimmed = latex.trim();
    if (!trimmed) {
      return { html: '', error: null as string | null };
    }
    try {
      const html = katex.renderToString(trimmed, {
        displayMode: state?.mode === 'block',
        throwOnError: true,
        strict: false,
      });
      return { html, error: null as string | null };
    } catch (err) {
      const fallbackHtml = katex.renderToString(trimmed, {
        displayMode: state?.mode === 'block',
        throwOnError: false,
        strict: false,
      });
      return {
        html: fallbackHtml,
        error: err instanceof Error ? err.message : 'Cú pháp LaTeX chưa hợp lệ',
      };
    }
  }, [latex, state?.mode]);

  if (!state) return null;

  const isEditing = typeof state.pos === 'number';

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = latex.trim();
    if (!cleaned) {
      if (isEditing && onDelete) {
        onDelete(state);
      } else {
        onClose();
      }
      return;
    }
    onSave(cleaned, state);
  };

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setLatex((prev) => (prev ? `${prev} ${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const caret = start + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="ed-math-modal-backdrop" onClick={onClose}>
      <form
        className="ed-math-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="ed-math-modal-head">
          <span className="ed-math-modal-title">
            <Sigma size={15} />
            {state.mode === 'block'
              ? 'Khối Toán học (KaTeX)'
              : 'Công thức trong dòng (Inline KaTeX)'}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Đóng (Esc)"
          >
            <X size={15} />
          </button>
        </div>

        <div className="ed-math-snippets">
          {MATH_SNIPPETS.map((item) => (
            <button
              key={item.label}
              type="button"
              className="ed-math-snippet-chip"
              onClick={() => insertSnippet(item.snippet)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <textarea
          ref={textareaRef}
          className="ed-math-textarea"
          rows={state.mode === 'block' ? 4 : 2}
          value={latex}
          onChange={(e) => setLatex(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            } else if (state.mode === 'inline' && e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder="Nhập biểu thức LaTeX, ví dụ: \int_{-L}^{L} f(x)\,dx ..."
          spellCheck={false}
        />

        <div className="ed-math-preview-box">
          <div className="ed-math-preview-label">Xem trước</div>
          {preview.html ? (
            <div
              className="ed-math-preview-render"
              dangerouslySetInnerHTML={{ __html: preview.html }}
            />
          ) : (
            <div className="ed-math-preview-empty">
              Nhập LaTeX ở trên để xem công thức hiển thị trực tiếp
            </div>
          )}
          {preview.error && (
            <div className="ed-math-preview-err">{preview.error}</div>
          )}
        </div>

        <div className="ed-math-modal-footer">
          {isEditing && onDelete ? (
            <button
              type="button"
              className="ed-btn-danger"
              onClick={() => onDelete(state)}
            >
              <Trash2 size={13} />
              Xóa công thức
            </button>
          ) : (
            <span className="ed-math-shortcut-hint">
              {state.mode === 'block' ? 'Ctrl + Enter để lưu' : 'Enter để lưu'}
            </span>
          )}
          <div className="ed-math-footer-right">
            <button type="button" className="ed-btn-ghost" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="ed-btn-primary">
              <Check size={13} />
              {isEditing ? 'Cập nhật' : 'Chèn công thức'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
