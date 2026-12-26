import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CalloutNodeView, type CalloutTone } from './CalloutNodeView';

export interface CalloutOptions {
  HTMLAttributes: Record<string, any>;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      insertCallout: (attrs?: { icon?: string; tone?: CalloutTone }) => ReturnType;
      toggleCallout: (attrs?: { icon?: string; tone?: CalloutTone }) => ReturnType;
    };
  }
}

export const CalloutExtension = Node.create<CalloutOptions>({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      icon: {
        default: '💡',
        parseHTML: (element) => element.getAttribute('data-icon') || '💡',
        renderHTML: (attributes) => ({ 'data-icon': attributes.icon || '💡' }),
      },
      tone: {
        default: 'teal',
        parseHTML: (element) => element.getAttribute('data-tone') || 'teal',
        renderHTML: (attributes) => ({ 'data-tone': attributes.tone || 'teal' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': 'callout',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      insertCallout:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              icon: attrs?.icon || '💡',
              tone: attrs?.tone || 'teal',
            },
            content: [{ type: 'paragraph' }],
          });
        },
      toggleCallout:
        (attrs) =>
        ({ commands }) => {
          return commands.toggleWrap(this.name, {
            icon: attrs?.icon || '💡',
            tone: attrs?.tone || 'teal',
          });
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { selection } = this.editor.state;
        const { $anchor, empty } = selection;
        if (!empty || $anchor.parentOffset !== 0) return false;
        if ($anchor.depth >= 2 && $anchor.node(-1).type.name === this.name) {
          if ($anchor.parent.textContent.length === 0 && $anchor.node(-1).childCount === 1) {
            return this.editor.commands.lift(this.name);
          }
        }
        return false;
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
});
