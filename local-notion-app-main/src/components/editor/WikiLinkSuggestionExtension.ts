import { Extension } from '@tiptap/core';
import { ReactRenderer } from '@tiptap/react';
import Suggestion, { type SuggestionOptions } from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';
import type { LinkTarget } from '../../utils/backlinks';
import {
  WikiLinkSuggestionMenu,
  type WikiLinkMenuRef,
} from './WikiLinkSuggestionMenu';

const WIKILINK_PLUGIN_KEY = new PluginKey('localNotionWikiLinkSuggestion');

function normalizeSearch(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export interface WikiLinkSuggestionOptions {
  getTargets: () => LinkTarget[];
}

function positionPopover(
  container: HTMLDivElement,
  clientRect?: (() => DOMRect | null) | null
) {
  const rect = clientRect?.();
  if (!rect) return;
  const menuWidth = 286;
  const maxHeight = 320;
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

export const WikiLinkSuggestionExtension =
  Extension.create<WikiLinkSuggestionOptions>({
    name: 'wikiLinkSuggestion',

    addOptions() {
      return {
        getTargets: () => [],
      };
    },

    addProseMirrorPlugins() {
      const getTargets = this.options.getTargets;

      const config: Omit<SuggestionOptions<LinkTarget, { title: string }>, 'editor'> = {
        pluginKey: WIKILINK_PLUGIN_KEY,
        char: '[[',
        allowSpaces: true,
        startOfLine: false,
        allow: ({ state }) => {
          const $from = state.selection.$from;
          if ($from.parent.type.name === 'codeBlock') return false;
          return true;
        },
        items: ({ query }) => {
          const targets = getTargets();
          const q = normalizeSearch(query.trim());
          if (!q) return targets.slice(0, 10);
          return targets
            .filter((t) => normalizeSearch(`${t.title} ${t.badge}`).includes(q))
            .slice(0, 10);
        },
        command: ({ editor, range, props }) => {
          const title = (props?.title || '').trim();
          if (!title) return;
          editor
            .chain()
            .focus()
            .insertContentAt(range, `[[${title}]] `)
            .run();
        },
        render: () => {
          let component: ReactRenderer<WikiLinkMenuRef> | null = null;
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
              component = new ReactRenderer(WikiLinkSuggestionMenu, {
                props: {
                  items: props.items,
                  query: props.query,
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
                query: props.query,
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
          ...config,
        }),
      ];
    },
  });
