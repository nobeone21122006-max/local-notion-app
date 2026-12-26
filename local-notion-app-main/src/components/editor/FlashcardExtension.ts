import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { FlashcardNodeView } from './FlashcardNodeView';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    flashcard: {
      insertFlashcard: (attrs?: {
        front?: string;
        back?: string;
        label?: string;
      }) => ReturnType;
    };
  }
}

export const FlashcardExtension = Node.create({
  name: 'flashcard',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      front: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-front') || '',
        renderHTML: (attrs) => ({ 'data-front': attrs.front || '' }),
      },
      back: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-back') || '',
        renderHTML: (attrs) => ({ 'data-back': attrs.back || '' }),
      },
      label: {
        default: 'Ôn tập',
        parseHTML: (el) => el.getAttribute('data-label') || 'Ôn tập',
        renderHTML: (attrs) => ({ 'data-label': attrs.label || 'Ôn tập' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="flashcard"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'flashcard' }),
    ];
  },

  addCommands() {
    return {
      insertFlashcard:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              front: attrs?.front || '',
              back: attrs?.back || '',
              label: attrs?.label || 'Ôn tập',
            },
          });
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(FlashcardNodeView);
  },
});
