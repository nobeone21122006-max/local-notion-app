import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { BubbleMenuPlugin } from '@tiptap/extension-bubble-menu';
import { PluginKey } from '@tiptap/pm/state';
import {
  Bold,
  Check,
  Code,
  Italic,
  Link2,
  Palette,
  Radical,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Underline,
  Unlink,
} from 'lucide-react';

interface EditorBubbleMenuProps {
  editor: Editor | null;
  onOpenInlineMath: (initialLatex: string) => void;
}

const TEXT_COLORS = [
  { label: 'Mặc định', value: '' },
  { label: 'Xanh dương', value: '#60a5fa' },
  { label: 'Xanh ngọc', value: '#34d399' },
  { label: 'Cam san hô', value: '#f97316' },
  { label: 'Đỏ nổi bật', value: '#f87171' },
  { label: 'Tím', value: '#c084fc' },
  { label: 'Vàng hổ phách', value: '#fbbf24' },
];

const HIGHLIGHT_COLORS = [
  { label: 'Tắt tô nền', value: '' },
  { label: 'Vàng', value: 'rgba(250, 204, 21, 0.28)' },
  { label: 'Xanh dương', value: 'rgba(59, 130, 246, 0.28)' },
  { label: 'Xanh lá', value: 'rgba(16, 185, 129, 0.26)' },
  { label: 'Hồng san hô', value: 'rgba(244, 63, 94, 0.24)' },
  { label: 'Tím', value: 'rgba(168, 85, 247, 0.26)' },
];

export function EditorBubbleMenu({
  editor,
  onOpenInlineMath,
}: EditorBubbleMenuProps) {
  const menuElRef = useRef<HTMLDivElement | null>(null);
  const pluginKeyRef = useRef(new PluginKey('localNotionBubbleMenu'));
  const [, forceTick] = useState(0);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  const [linkInput, setLinkInput] = useState('');

  if (!menuElRef.current && typeof document !== 'undefined') {
    const el = document.createElement('div');
    el.className = 'ed-bubble-portal';
    el.style.visibility = 'hidden';
    el.style.position = 'absolute';
    menuElRef.current = el;
  }

  useEffect(() => {
    if (!editor || editor.isDestroyed || !menuElRef.current) return;

    const element = menuElRef.current;
    element.style.visibility = 'hidden';
    element.style.position = 'absolute';

    const plugin = BubbleMenuPlugin({
      pluginKey: pluginKeyRef.current,
      editor,
      element,
      updateDelay: 120,
      shouldShow: ({ editor: ed, state }) => {
        if (!ed.isEditable) return false;
        if (ed.view.composing) return false;
        const { selection } = state;
        if (selection.empty) return false;
        if (ed.isActive('codeBlock')) return false;
        const selectedText = state.doc.textBetween(selection.from, selection.to, ' ').trim();
        return selectedText.length > 0;
      },
    });

    editor.registerPlugin(plugin);

    const handleSync = () => {
      forceTick((n) => (n + 1) % 10000);
      if (editor.state.selection.empty) {
        setColorMenuOpen(false);
        setLinkMode(false);
      }
    };

    editor.on('selectionUpdate', handleSync);
    editor.on('transaction', handleSync);

    return () => {
      editor.off('selectionUpdate', handleSync);
      editor.off('transaction', handleSync);
      if (!editor.isDestroyed) {
        editor.unregisterPlugin(pluginKeyRef.current);
      }
      window.requestAnimationFrame(() => {
        if (element.parentNode) {
          element.parentNode.removeChild(element);
        }
      });
    };
  }, [editor]);

  if (!editor || !menuElRef.current) return null;

  const handleOpenLinkEditor = () => {
    setColorMenuOpen(false);
    const existing = String(editor.getAttributes('link')?.href || '');
    setLinkInput(existing);
    setLinkMode((v) => !v);
  };

  const applyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkInput.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(raw) || raw.startsWith('mailto:')
        ? raw
        : `https://${raw}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setLinkMode(false);
  };

  const handleConvertToInlineMath = () => {
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to, ' ').trim();
    setColorMenuOpen(false);
    setLinkMode(false);
    onOpenInlineMath(selectedText);
  };

  return createPortal(
    <div
      className="ed-bubble-menu"
      onMouseDown={(e) => {
        // Giữ nguyên vùng chọn văn bản khi bấm các nút format (trừ input nhập link)
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
    >
      <div className="ed-bubble-row">
        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('bold') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="In đậm (Ctrl+B)"
        >
          <Bold size={14} />
        </button>
        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('italic') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="In nghiêng (Ctrl+I)"
        >
          <Italic size={14} />
        </button>
        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('underline') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Gạch chân (Ctrl+U)"
        >
          <Underline size={14} />
        </button>
        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('strike') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Gạch ngang"
        >
          <Strikethrough size={14} />
        </button>

        <span className="ed-bubble-sep" />

        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('superscript') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
          title="Chỉ số trên (x²)"
        >
          <SuperscriptIcon size={14} />
        </button>
        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('subscript') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleSubscript().run()}
          title="Chỉ số dưới (x₂)"
        >
          <SubscriptIcon size={14} />
        </button>
        <button
          type="button"
          className="ed-bubble-btn"
          onClick={handleConvertToInlineMath}
          title="Chuyển đoạn chọn thành công thức KaTeX trong dòng"
        >
          <Radical size={14} />
        </button>

        <span className="ed-bubble-sep" />

        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('code') ? 'is-active' : ''}`}
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="Code trong dòng"
        >
          <Code size={14} />
        </button>
        <button
          type="button"
          className={`ed-bubble-btn ${colorMenuOpen ? 'is-active' : ''}`}
          onClick={() => {
            setLinkMode(false);
            setColorMenuOpen((v) => !v);
          }}
          title="Màu chữ & Tô sáng (Highlight)"
        >
          <Palette size={14} />
        </button>
        <button
          type="button"
          className={`ed-bubble-btn ${editor.isActive('link') || linkMode ? 'is-active' : ''}`}
          onClick={handleOpenLinkEditor}
          title="Gắn / sửa liên kết (Link)"
        >
          <Link2 size={14} />
        </button>
      </div>

      {colorMenuOpen && (
        <div className="ed-bubble-popover">
          <div className="ed-color-group">
            <span className="ed-color-label">Màu chữ</span>
            <div className="ed-color-dots">
              {TEXT_COLORS.map((c) => (
                <button
                  key={`fg-${c.label}`}
                  type="button"
                  className="ed-color-dot"
                  style={{
                    backgroundColor: c.value || 'transparent',
                    borderColor: c.value || 'var(--border-strong)',
                  }}
                  title={c.label}
                  onClick={() => {
                    if (!c.value) {
                      editor.chain().focus().unsetColor().run();
                    } else {
                      editor.chain().focus().setColor(c.value).run();
                    }
                    setColorMenuOpen(false);
                  }}
                >
                  {!c.value && '×'}
                </button>
              ))}
            </div>
          </div>

          <div className="ed-color-group">
            <span className="ed-color-label">Tô nền</span>
            <div className="ed-color-dots">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={`bg-${c.label}`}
                  type="button"
                  className="ed-color-dot"
                  style={{
                    backgroundColor: c.value || 'transparent',
                    borderColor: c.value ? 'rgba(255,255,255,0.2)' : 'var(--border-strong)',
                  }}
                  title={c.label}
                  onClick={() => {
                    if (!c.value) {
                      editor.chain().focus().unsetHighlight().run();
                    } else {
                      editor.chain().focus().toggleHighlight({ color: c.value }).run();
                    }
                    setColorMenuOpen(false);
                  }}
                >
                  {!c.value && '×'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {linkMode && (
        <form className="ed-bubble-link-form" onSubmit={applyLink}>
          <input
            type="text"
            autoFocus
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="https://..."
          />
          <button type="submit" className="ed-bubble-link-apply" title="Áp dụng">
            <Check size={13} />
          </button>
          {editor.isActive('link') && (
            <button
              type="button"
              className="ed-bubble-link-remove"
              title="Gỡ liên kết"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                setLinkMode(false);
              }}
            >
              <Unlink size={13} />
            </button>
          )}
        </form>
      )}
    </div>,
    menuElRef.current
  );
}
