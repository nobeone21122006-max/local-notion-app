import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import { Link2 } from 'lucide-react';
import type { LinkTarget } from '../../utils/backlinks';

export interface WikiLinkMenuRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

interface WikiLinkSuggestionMenuProps {
  items: LinkTarget[];
  query: string;
  command: (item: { title: string }) => void;
}

export const WikiLinkSuggestionMenu = forwardRef<
  WikiLinkMenuRef,
  WikiLinkSuggestionMenuProps
>(function WikiLinkSuggestionMenu({ items, query, command }, ref) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items, query]);

  const trimmedQuery = query.trim();
  const hasExact = items.some(
    (i) => i.title.trim().toLowerCase() === trimmedQuery.toLowerCase()
  );

  const totalCount = items.length + (trimmedQuery && !hasExact ? 1 : 0);

  const selectIndex = (idx: number) => {
    if (idx < items.length) {
      command({ title: items[idx].title });
    } else if (trimmedQuery && !hasExact) {
      command({ title: trimmedQuery });
    }
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (totalCount === 0) return false;
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + totalCount - 1) % totalCount);
        return true;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % totalCount);
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        selectIndex(selectedIndex);
        return true;
      }
      return false;
    },
  }));

  return (
    <div className="ed-slash-menu ed-wikilink-menu" role="listbox">
      <div className="ed-slash-header">LIÊN KẾT CHÉO [[WIKILINK]]</div>
      <div className="ed-slash-list">
        {items.map((item, idx) => (
          <button
            key={`${item.kind}-${item.id}`}
            type="button"
            className={`ed-slash-item ${idx === selectedIndex ? 'is-selected' : ''}`}
            onMouseEnter={() => setSelectedIndex(idx)}
            onMouseDown={(e) => {
              e.preventDefault();
              selectIndex(idx);
            }}
          >
            <span className="ed-slash-item-icon">
              <Link2 size={14} />
            </span>
            <span className="ed-slash-item-body">
              <span className="ed-slash-item-title">{item.title}</span>
              <span className="ed-slash-item-desc">{item.badge}</span>
            </span>
          </button>
        ))}

        {trimmedQuery && !hasExact && (
          <button
            type="button"
            className={`ed-slash-item ${
              selectedIndex === items.length ? 'is-selected' : ''
            }`}
            onMouseEnter={() => setSelectedIndex(items.length)}
            onMouseDown={(e) => {
              e.preventDefault();
              selectIndex(items.length);
            }}
          >
            <span className="ed-slash-item-icon">
              <Link2 size={14} />
            </span>
            <span className="ed-slash-item-body">
              <span className="ed-slash-item-title">
                Chèn liên kết mới: [[{trimmedQuery}]]
              </span>
              <span className="ed-slash-item-desc">
                Bấm chip ở đầu trang để tạo trang mới sau
              </span>
            </span>
          </button>
        )}

        {totalCount === 0 && (
          <div className="ed-slash-empty">
            Gõ tên tài liệu, mục tiêu, CRM hoặc bảng trắng...
          </div>
        )}
      </div>
    </div>
  );
});
