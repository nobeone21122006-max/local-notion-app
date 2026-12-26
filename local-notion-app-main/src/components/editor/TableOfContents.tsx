import React, { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { ListTree } from 'lucide-react';

export interface TocHeading {
  index: number;
  level: number;
  text: string;
  pos: number;
}

interface TableOfContentsProps {
  editor: Editor | null;
  scrollContainerRef: React.RefObject<HTMLDivElement>;
}

function collectHeadings(editor: Editor): TocHeading[] {
  const headings: TocHeading[] = [];
  let idx = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const text = node.textContent.trim();
      if (text) {
        headings.push({
          index: idx,
          level: Number(node.attrs.level) || 1,
          text,
          pos,
        });
      }
      idx += 1;
    }
  });
  return headings;
}

export function TableOfContents({
  editor,
  scrollContainerRef,
}: TableOfContentsProps) {
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const update = () => {
      setHeadings(collectHeadings(editor));
    };
    update();
    editor.on('update', update);
    return () => {
      editor.off('update', update);
    };
  }, [editor]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !editor || headings.length === 0) return;

    const handleScroll = () => {
      const domHeadings = editor.view.dom.querySelectorAll('h1, h2, h3');
      if (domHeadings.length === 0) return;
      const containerTop = container.getBoundingClientRect().top;
      let current = headings[0]?.index ?? 0;

      for (const h of headings) {
        const el = domHeadings[h.index];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top - containerTop <= 96) {
          current = h.index;
        } else {
          break;
        }
      }
      setActiveIndex(current);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [editor, headings, scrollContainerRef]);

  const scrollToHeading = (item: TocHeading) => {
    if (!editor || editor.isDestroyed) return;
    const domHeadings = editor.view.dom.querySelectorAll('h1, h2, h3');
    const target = domHeadings[item.index];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveIndex(item.index);
    }
  };

  if (headings.length === 0) {
    return (
      <aside className="ed-toc-card ed-toc-card--empty" aria-label="Mục lục">
        <div className="ed-toc-header">
          <ListTree size={13} />
          <span>MỤC LỤC</span>
        </div>
        <p className="ed-toc-empty-hint">
          Thêm tiêu đề (<code>/h1</code>, <code>/h2</code>, <code>/h3</code>) để tự động tạo mục lục.
        </p>
      </aside>
    );
  }

  return (
    <aside className="ed-toc-card" aria-label="Mục lục">
      <div className="ed-toc-header">
        <ListTree size={13} />
        <span>MỤC LỤC</span>
      </div>
      <nav className="ed-toc-list">
        {headings.map((item, order) => (
          <button
            key={`${item.index}-${item.pos}`}
            type="button"
            className={`ed-toc-item ed-toc-lvl-${item.level} ${
              activeIndex === item.index ? 'is-active' : ''
            }`}
            onClick={() => scrollToHeading(item)}
            title={item.text}
          >
            <span className="ed-toc-num">{order + 1}.</span>
            <span className="ed-toc-text">{item.text}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
