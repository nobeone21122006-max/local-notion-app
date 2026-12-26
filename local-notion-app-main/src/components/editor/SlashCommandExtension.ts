import { Extension } from '@tiptap/core';
import { ReactRenderer } from '@tiptap/react';
import Suggestion, { type SuggestionOptions } from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';
import {
  ChevronRight,
  Code2,
  CreditCard,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Radical,
  Sigma,
  Table2,
} from 'lucide-react';
import {
  SlashCommandMenu,
  type SlashCommandItem,
  type SlashCommandMenuRef,
} from './SlashCommandMenu';

const SLASH_PLUGIN_KEY = new PluginKey('localNotionSlashCommand');

function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export interface SlashCommandOptions {
  onOpenMathModal: (mode: 'block' | 'inline') => void;
  onOpenImageModal: () => void;
}

function buildSlashItems(
  onOpenMathModal: (mode: 'block' | 'inline') => void,
  onOpenImageModal: () => void
): SlashCommandItem[] {
  return [
    {
      id: 'math-block',
      title: 'Khối Toán học (KaTeX)',
      description: 'Công thức LaTeX căn giữa cỡ lớn',
      keywords: ['math', 'katex', 'latex', 'toan', 'cong thuc', 'phuong trinh'],
      icon: Radical,
      badge: 'LaTeX',
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onOpenMathModal('block');
      },
    },
    {
      id: 'toggle',
      title: 'Danh sách Toggle (Đóng/Mở)',
      description: 'Khối thu gọn cho ví dụ, lời giải, chứng minh',
      keywords: ['toggle', 'details', 'dong mo', 'collapse', 'thu gon'],
      icon: ChevronRight,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setDetails().run();
      },
    },
    {
      id: 'callout',
      title: 'Khối Callout (Ghi chú / Mẹo)',
      description: 'Hộp nổi bật cho mẹo ôn thi, lưu ý, định nghĩa',
      keywords: ['callout', 'meo', 'ghi chu', 'luu y', 'tip', 'note', 'box'],
      icon: Lightbulb,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertCallout({ icon: '💡', tone: 'teal' })
          .run();
      },
    },
    {
      id: 'code-block',
      title: 'Khối Code (Highlight)',
      description: 'Tô màu cú pháp Python, TS, C++, SQL + nút Sao chép',
      keywords: ['code', 'python', 'js', 'ts', 'cpp', 'sql', 'lap trinh'],
      icon: Code2,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setCodeBlock({ language: 'python' })
          .run();
      },
    },
    {
      id: 'flashcard',
      title: 'Thẻ Flashcard (Ôn tập)',
      description: 'Thẻ lật Mặt trước / Mặt sau hỗ trợ công thức $LaTeX$',
      keywords: ['flashcard', 'the', 'on tap', 'card', 'quiz', 'hocthuoc'],
      icon: CreditCard,
      badge: 'Ôn tập',
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).insertFlashcard().run();
      },
    },
    {
      id: 'table',
      title: 'Bảng dữ liệu',
      description: 'Chèn bảng 3×3 có hàng tiêu đề và kéo độ rộng cột',
      keywords: ['table', 'bang', 'du lieu', 'grid'],
      icon: Table2,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
      },
    },
    {
      id: 'mermaid',
      title: 'Sơ đồ Mermaid',
      description: 'Vẽ Flowchart, Sequence, Mindmap, State bằng mã văn bản',
      keywords: ['mermaid', 'so do', 'diagram', 'flowchart', 'mindmap', 'bieu do'],
      icon: GitBranch,
      badge: 'SVG',
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).insertMermaid().run();
      },
    },
    {
      id: 'image',
      title: 'Hình ảnh (Drive / URL)',
      description: 'Tải lên Google Drive 15 GB hoặc dán link HTTPS (không base64)',
      keywords: ['image', 'anh', 'hinh', 'photo', 'picture', 'drive'],
      icon: ImageIcon,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onOpenImageModal();
      },
    },
    {
      id: 'math-inline',
      title: 'Toán trong dòng (Inline KaTeX)',
      description: 'Chèn biểu thức LaTeX ngay giữa câu văn',
      keywords: ['inline', 'math', 'katex', 'toan', 'bieu thuc'],
      icon: Sigma,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();
        onOpenMathModal('inline');
      },
    },
    {
      id: 'h1',
      title: 'Tiêu đề 1 (H1)',
      description: 'Mục lớn — tự động đưa vào Mục lục',
      keywords: ['h1', 'heading', 'tieu de', 'muc lon'],
      icon: Heading1,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode('heading', { level: 1 })
          .run();
      },
    },
    {
      id: 'h2',
      title: 'Tiêu đề 2 (H2)',
      description: 'Mục vừa — tự động đưa vào Mục lục',
      keywords: ['h2', 'heading', 'tieu de', 'muc vua'],
      icon: Heading2,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode('heading', { level: 2 })
          .run();
      },
    },
    {
      id: 'h3',
      title: 'Tiêu đề 3 (H3)',
      description: 'Tiểu mục con — tự động đưa vào Mục lục',
      keywords: ['h3', 'heading', 'tieu de', 'muc nho'],
      icon: Heading3,
      command: ({ editor, range }) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode('heading', { level: 3 })
          .run();
      },
    },
    {
      id: 'bullet-list',
      title: 'Danh sách gạch đầu dòng',
      description: 'Danh sách ý chính không đánh số',
      keywords: ['bullet', 'list', 'danh sach', 'gach dau dong', 'ul'],
      icon: List,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBulletList().run();
      },
    },
    {
      id: 'ordered-list',
      title: 'Danh sách đánh số',
      description: 'Các bước theo thứ tự 1, 2, 3...',
      keywords: ['ordered', 'number', 'danh sach', 'so', 'ol'],
      icon: ListOrdered,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleOrderedList().run();
      },
    },
    {
      id: 'task-list',
      title: 'Danh sách Checklist (Todo)',
      description: 'Hộp kiểm công việc có thể tick hoàn thành',
      keywords: ['task', 'todo', 'check', 'checklist', 'viec'],
      icon: ListChecks,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleTaskList().run();
      },
    },
    {
      id: 'blockquote',
      title: 'Trích dẫn (Quote)',
      description: 'Định lý, câu trích dẫn hoặc đoạn nhấn mạnh',
      keywords: ['quote', 'blockquote', 'trich dan', 'dinh ly'],
      icon: Quote,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).toggleBlockquote().run();
      },
    },
    {
      id: 'divider',
      title: 'Đường phân cách',
      description: 'Ngăn cách rõ ràng giữa các phần',
      keywords: ['hr', 'divider', 'phan cach', 'ke ngang', 'line'],
      icon: Minus,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).setHorizontalRule().run();
      },
    },
  ];
}

function positionPopover(
  container: HTMLDivElement,
  clientRect?: (() => DOMRect | null) | null
) {
  const rect = clientRect?.();
  if (!rect) return;
  const menuWidth = 286;
  const maxHeight = 360;
  const padding = 12;

  let left = rect.left;
  if (left + menuWidth > window.innerWidth - padding) {
    left = Math.max(padding, window.innerWidth - menuWidth - padding);
  }

  let top = rect.bottom + 6;
  if (top + maxHeight > window.innerHeight - padding && rect.top > maxHeight) {
    top = Math.max(padding, rect.top - maxHeight - 6);
  }

  container.style.left = `${left}px`;
  container.style.top = `${top}px`;
}

export const SlashCommandExtension = Extension.create<SlashCommandOptions>({
  name: 'slashCommand',

  addOptions() {
    return {
      onOpenMathModal: () => {},
      onOpenImageModal: () => {},
    };
  },

  addProseMirrorPlugins() {
    const items = buildSlashItems(
      this.options.onOpenMathModal,
      this.options.onOpenImageModal
    );

    const suggestionConfig: Omit<SuggestionOptions<SlashCommandItem>, 'editor'> = {
      pluginKey: SLASH_PLUGIN_KEY,
      char: '/',
      allowSpaces: false,
      startOfLine: false,
      allow: ({ state }) => {
        const $from = state.selection.$from;
        // Không bật slash menu bên trong code block
        if ($from.parent.type.name === 'codeBlock') return false;
        return true;
      },
      items: ({ query }) => {
        const q = stripVietnameseDiacritics(query.trim());
        if (!q) return items;
        return items.filter((item) => {
          const hay = stripVietnameseDiacritics(
            `${item.title} ${item.description} ${item.keywords.join(' ')}`
          );
          return hay.includes(q);
        });
      },
      command: ({ editor, range, props }) => {
        props.command({ editor, range });
      },
      render: () => {
        let component: ReactRenderer<SlashCommandMenuRef> | null = null;
        let container: HTMLDivElement | null = null;

        const cleanup = () => {
          component?.destroy();
          component = null;
          if (container && container.parentNode) {
            container.parentNode.removeChild(container);
          }
          container = null;
        };

        return {
          onStart: (props) => {
            container = document.createElement('div');
            container.className = 'ed-slash-portal';
            document.body.appendChild(container);

            component = new ReactRenderer(SlashCommandMenu, {
              props: {
                items: props.items,
                command: props.command,
              },
              editor: props.editor,
            });
            container.appendChild(component.element);
            positionPopover(container, props.clientRect);
          },
          onUpdate: (props) => {
            component?.updateProps({
              items: props.items,
              command: props.command,
            });
            if (container) {
              positionPopover(container, props.clientRect);
            }
          },
          onKeyDown: (props) => {
            if (props.event.key === 'Escape') {
              cleanup();
              return true;
            }
            return component?.ref?.onKeyDown(props) ?? false;
          },
          onExit: () => {
            cleanup();
          },
        };
      },
    };

    return [
      Suggestion({
        editor: this.editor,
        ...suggestionConfig,
      }),
    ];
  },
});
