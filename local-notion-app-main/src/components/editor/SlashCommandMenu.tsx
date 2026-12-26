import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { LucideIcon } from 'lucide-react';

export interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: LucideIcon;
  badge?: string;
  command: (ctx: { editor: any; range: { from: number; to: number } }) => void;
}

export interface SlashCommandMenuRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

interface SlashCommandMenuProps {
  items: SlashCommandItem[];
  command: (item: SlashCommandItem) => void;
}

export const SlashCommandMenu = forwardRef<
  SlashCommandMenuRef,
  SlashCommandMenuProps
>(function SlashCommandMenu({ items, command }, ref) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items]);

  useEffect(() => {
    const activeEl = itemRefs.current[selectedIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const selectItem = (index: number) => {
    const item = items[index];
    if (item) {
      command(item);
    }
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (items.length === 0) return false;
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + items.length - 1) % items.length);
        return true;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % items.length);
        return true;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        selectItem(selectedIndex);
        return true;
      }
      return false;
    },
  }));

  if (items.length === 0) {
    return (
      <div className="ed-slash-menu">
        <div className="ed-slash-empty">Không tìm thấy khối phù hợp</div>
      </div>
    );
  }

  return (
    <div className="ed-slash-menu" role="listbox" aria-label="Chèn khối nội dung">
      <div className="ed-slash-header">CHÈN KHỐI</div>
      <div className="ed-slash-list">
        {items.map((item, idx) => {
          const Icon = item.icon;
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`ed-slash-item ${isSelected ? 'is-selected' : ''}`}
              onMouseEnter={() => setSelectedIndex(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                selectItem(idx);
              }}
            >
              <span className="ed-slash-item-icon">
                <Icon size={15} />
              </span>
              <span className="ed-slash-item-body">
                <span className="ed-slash-item-title">{item.title}</span>
                <span className="ed-slash-item-desc">{item.description}</span>
              </span>
              {item.badge && (
                <span className="ed-slash-item-badge">{item.badge}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});
