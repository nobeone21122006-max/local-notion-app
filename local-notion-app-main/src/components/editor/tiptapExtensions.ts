import { ReactNodeViewRenderer } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { CharacterCount, Placeholder, TrailingNode } from '@tiptap/extensions';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import {
  Details,
  DetailsContent,
  DetailsSummary,
} from '@tiptap/extension-details';
import { Mathematics } from '@tiptap/extension-mathematics';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { TableKit } from '@tiptap/extension-table';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Image from '@tiptap/extension-image';
import { common, createLowlight } from 'lowlight';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { LinkTarget } from '../../utils/backlinks';
import { CalloutExtension } from './CalloutExtension';
import { CodeBlockNodeView } from './CodeBlockNodeView';
import { FlashcardExtension } from './FlashcardExtension';
import { MermaidExtension } from './MermaidExtension';
import { SlashCommandExtension } from './SlashCommandExtension';
import { WikiLinkSuggestionExtension } from './WikiLinkSuggestionExtension';

const lowlight = createLowlight(common);

const CustomCodeBlockLowlight = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView);
  },
}).configure({
  lowlight,
  defaultLanguage: 'python',
});

export interface CreateEditorExtensionsOptions {
  onClickInlineMath: (node: PmNode, pos: number) => void;
  onClickBlockMath: (node: PmNode, pos: number) => void;
  onOpenMathModal: (mode: 'block' | 'inline') => void;
  onOpenImageModal: () => void;
  getLinkTargets: () => LinkTarget[];
}

export function createEditorExtensions({
  onClickInlineMath,
  onClickBlockMath,
  onOpenMathModal,
  onOpenImageModal,
  getLinkTargets,
}: CreateEditorExtensionsOptions) {
  return [
    StarterKit.configure({
      codeBlock: false,
      heading: {
        levels: [1, 2, 3],
      },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      },
    }),
    Placeholder.configure({
      includeChildren: true,
      placeholder: ({ node }) => {
        if (node.type.name === 'heading') {
          return `Tiêu đề ${node.attrs.level || 1}...`;
        }
        if (node.type.name === 'detailsSummary') {
          return 'Tiêu đề Toggle (bấm để đóng/mở)...';
        }
        return "Gõ '/' để chèn khối (KaTeX, Toggle, Callout, Code, Bảng)...";
      },
    }),
    CharacterCount,
    TrailingNode,
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    Details.configure({
      persist: true,
      openClassName: 'is-open',
      openWithoutDelay: true,
      HTMLAttributes: {
        class: 'ed-details',
      },
    }),
    DetailsSummary.configure({
      HTMLAttributes: {
        class: 'ed-details-summary',
      },
    }),
    DetailsContent.configure({
      HTMLAttributes: {
        class: 'ed-details-content',
      },
    }),
    Mathematics.configure({
      katexOptions: {
        throwOnError: false,
        strict: false,
      },
      inlineOptions: {
        onClick: onClickInlineMath,
      },
      blockOptions: {
        onClick: onClickBlockMath,
      },
    }),
    CustomCodeBlockLowlight,
    TableKit.configure({
      table: {
        resizable: true,
        renderWrapper: true,
        HTMLAttributes: {
          class: 'ed-table',
        },
      },
    }),
    TextStyle,
    Color,
    Highlight.configure({
      multicolor: true,
    }),
    Subscript,
    Superscript,
    Image.configure({
      inline: false,
      allowBase64: false,
      HTMLAttributes: {
        class: 'ed-image',
        loading: 'lazy',
      },
    }),
    CalloutExtension,
    FlashcardExtension,
    MermaidExtension,
    SlashCommandExtension.configure({
      onOpenMathModal,
      onOpenImageModal,
    }),
    WikiLinkSuggestionExtension.configure({
      getTargets: getLinkTargets,
    }),
  ];
}
