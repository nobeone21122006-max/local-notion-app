import React, { useMemo, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import katex from 'katex';
import { Check, Pencil, RotateCw, Trash2 } from 'lucide-react';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Render text có hỗ trợ công thức KaTeX trong $...$ hoặc $$...$$ an toàn (escape mọi HTML khác).
 */
function renderRichFlashcardHtml(raw: string): string {
  const text = String(raw || '');
  if (!text.trim()) return '';
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(text.slice(lastIndex, match.index)).replace(/\n/g, '<br/>');
    }
    const displayLatex = match[1];
    const inlineLatex = match[2];
    const latex = (displayLatex ?? inlineLatex ?? '').trim();
    try {
      result += katex.renderToString(latex, {
        displayMode: Boolean(displayLatex),
        throwOnError: false,
        strict: false,
      });
    } catch {
      result += escapeHtml(match[0]);
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    result += escapeHtml(text.slice(lastIndex)).replace(/\n/g, '<br/>');
  }
  return result;
}

export function FlashcardNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const front = String(node.attrs.front || '');
  const back = String(node.attrs.back || '');
  const label = String(node.attrs.label || 'Ôn tập');

  const [isEditing, setIsEditing] = useState(!front.trim() && !back.trim());
  const [flipped, setFlipped] = useState(false);
  const [frontDraft, setFrontDraft] = useState(front);
  const [backDraft, setBackDraft] = useState(back);
  const [labelDraft, setLabelDraft] = useState(label);

  const frontHtml = useMemo(() => renderRichFlashcardHtml(front), [front]);
  const backHtml = useMemo(() => renderRichFlashcardHtml(back), [back]);

  const startEditing = () => {
    setFrontDraft(front);
    setBackDraft(back);
    setLabelDraft(label);
    setIsEditing(true);
  };

  const commitEdit = () => {
    updateAttributes({
      front: frontDraft.trim(),
      back: backDraft.trim(),
      label: labelDraft.trim() || 'Ôn tập',
    });
    setIsEditing(false);
    setFlipped(false);
  };

  return (
    <NodeViewWrapper
      className={`ed-flashcard ${flipped ? 'is-flipped' : ''} ${selected ? 'is-selected' : ''}`}
      contentEditable={false}
    >
      <div className="ed-flashcard-header">
        <div className="ed-flashcard-badge-group">
          <span className="ed-flashcard-pill">🃏 Flashcard</span>
          <span className="ed-flashcard-side">
            {isEditing
              ? 'Chỉnh sửa thẻ'
              : flipped
              ? 'Mặt sau · Đáp án'
              : `Mặt trước · ${label}`}
          </span>
        </div>

        <div className="ed-flashcard-actions">
          {!isEditing && (
            <button
              type="button"
              className="ed-card-mini-btn"
              onClick={() => setFlipped((v) => !v)}
              title="Lật thẻ xem đáp án / câu hỏi"
            >
              <RotateCw size={12} />
              <span>{flipped ? 'Xem câu hỏi' : 'Lật đáp án'}</span>
            </button>
          )}
          {isEditing ? (
            <button
              type="button"
              className="ed-card-mini-btn primary"
              onClick={commitEdit}
            >
              <Check size={12} />
              <span>Xong</span>
            </button>
          ) : (
            <button
              type="button"
              className="ed-card-mini-btn"
              onClick={startEditing}
              title="Sửa nội dung thẻ"
            >
              <Pencil size={12} />
              <span>Sửa</span>
            </button>
          )}
          <button
            type="button"
            className="ed-card-mini-btn danger"
            onClick={deleteNode}
            title="Xóa thẻ Flashcard"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {isEditing ? (
        <div className="ed-flashcard-form">
          <div className="ed-flashcard-field">
            <label>Nhãn ngắn (tuỳ chọn)</label>
            <input
              type="text"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              placeholder="Ví dụ: Giải tích 2, Định lý, Công thức..."
            />
          </div>
          <div className="ed-flashcard-field">
            <label>Mặt trước — Câu hỏi / Khái niệm (hỗ trợ $LaTeX$)</label>
            <textarea
              rows={2}
              value={frontDraft}
              onChange={(e) => setFrontDraft(e.target.value)}
              placeholder="Ví dụ: Điều kiện đủ để hàm $f(x)$ khai triển được thành chuỗi Fourier?"
            />
          </div>
          <div className="ed-flashcard-field">
            <label>Mặt sau — Đáp án / Lời giải (hỗ trợ $LaTeX$)</label>
            <textarea
              rows={3}
              value={backDraft}
              onChange={(e) => setBackDraft(e.target.value)}
              placeholder="Ví dụ: Điều kiện Dirichlet: $f(x)$ tuần hoàn chu kỳ $2L$, liên tục từng khúc và có đạo hàm từng khúc trên $[-L, L]$."
            />
          </div>
        </div>
      ) : (
        <div
          className="ed-flashcard-body"
          role="button"
          tabIndex={0}
          onClick={() => setFlipped((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFlipped((v) => !v);
            }
          }}
        >
          {!flipped ? (
            frontHtml ? (
              <div
                className="ed-flashcard-text ed-flashcard-front"
                dangerouslySetInnerHTML={{ __html: frontHtml }}
              />
            ) : (
              <div className="ed-flashcard-placeholder">
                Chưa có câu hỏi — bấm "Sửa" để nhập nội dung thẻ.
              </div>
            )
          ) : backHtml ? (
            <div
              className="ed-flashcard-text ed-flashcard-back"
              dangerouslySetInnerHTML={{ __html: backHtml }}
            />
          ) : (
            <div className="ed-flashcard-placeholder">
              Chưa có đáp án — bấm "Sửa" để thêm lời giải.
            </div>
          )}
          <div className="ed-flashcard-tap-hint">
            {flipped ? 'Bấm để quay lại câu hỏi' : 'Bấm vào thẻ để lật xem đáp án'}
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
}
