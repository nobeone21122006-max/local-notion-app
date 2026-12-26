import type { Page, TiptapDocJson } from '../db';
import { resolveInitialTiptapDoc } from './tiptapContent';

function renderInlineNodes(nodes?: any[]): string {
  if (!Array.isArray(nodes)) return '';
  return nodes
    .map((node) => {
      if (!node || typeof node !== 'object') return '';
      if (node.type === 'hardBreak') return '  \n';
      if (node.type === 'inlineMath') {
        return `$${String(node.attrs?.latex || '').trim()}$`;
      }
      if (node.type !== 'text') {
        return renderInlineNodes(node.content);
      }
      let out = String(node.text || '');
      const marks: any[] = Array.isArray(node.marks) ? node.marks : [];
      for (const mark of marks) {
        if (mark.type === 'code') {
          out = `\`${out}\``;
        } else if (mark.type === 'bold') {
          out = `**${out}**`;
        } else if (mark.type === 'italic') {
          out = `*${out}*`;
        } else if (mark.type === 'strike') {
          out = `~~${out}~~`;
        } else if (mark.type === 'underline') {
          out = `<u>${out}</u>`;
        } else if (mark.type === 'superscript') {
          out = `^${out}^`;
        } else if (mark.type === 'subscript') {
          out = `~${out}~`;
        } else if (mark.type === 'link' && mark.attrs?.href) {
          out = `[${out}](${mark.attrs.href})`;
        }
      }
      return out;
    })
    .join('');
}

function renderTableMarkdown(node: any): string {
  const rows: any[] = Array.isArray(node.content) ? node.content : [];
  if (rows.length === 0) return '';

  const matrix = rows.map((row) => {
    const cells: any[] = Array.isArray(row?.content) ? row.content : [];
    return cells.map((cell) =>
      renderBlockNodes(cell?.content, '')
        .replace(/\n+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim()
    );
  });

  const colCount = Math.max(1, ...matrix.map((r) => r.length));
  const padded = matrix.map((r) =>
    Array.from({ length: colCount }, (_, idx) => r[idx] || '')
  );

  const lines: string[] = [];
  lines.push(`| ${padded[0].join(' | ')} |`);
  lines.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
  for (let i = 1; i < padded.length; i++) {
    lines.push(`| ${padded[i].join(' | ')} |`);
  }
  return lines.join('\n');
}

function renderBlockNodes(nodes?: any[], indent = ''): string {
  if (!Array.isArray(nodes) || nodes.length === 0) return '';
  const blocks: string[] = [];

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;

    switch (node.type) {
      case 'heading': {
        const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
        blocks.push(`${'#'.repeat(level)} ${renderInlineNodes(node.content)}`);
        break;
      }
      case 'paragraph': {
        blocks.push(`${indent}${renderInlineNodes(node.content)}`);
        break;
      }
      case 'bulletList': {
        const items = (node.content || []).map((li: any) => {
          const text = renderBlockNodes(li.content, indent + '  ').trimStart();
          return `${indent}- ${text}`;
        });
        blocks.push(items.join('\n'));
        break;
      }
      case 'orderedList': {
        const items = (node.content || []).map((li: any, idx: number) => {
          const text = renderBlockNodes(li.content, indent + '   ').trimStart();
          return `${indent}${idx + 1}. ${text}`;
        });
        blocks.push(items.join('\n'));
        break;
      }
      case 'taskList': {
        const items = (node.content || []).map((ti: any) => {
          const mark = ti.attrs?.checked ? '[x]' : '[ ]';
          const text = renderBlockNodes(ti.content, indent + '  ').trimStart();
          return `${indent}- ${mark} ${text}`;
        });
        blocks.push(items.join('\n'));
        break;
      }
      case 'blockquote': {
        const inner = renderBlockNodes(node.content, '');
        blocks.push(
          inner
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')
        );
        break;
      }
      case 'callout': {
        const icon = String(node.attrs?.icon || '💡');
        const inner = renderBlockNodes(node.content, '');
        const lines = inner.split('\n');
        blocks.push(
          lines
            .map((line, i) => (i === 0 ? `> ${icon} ${line}` : `> ${line}`))
            .join('\n')
        );
        break;
      }
      case 'details': {
        const summaryNode = (node.content || []).find(
          (c: any) => c.type === 'detailsSummary'
        );
        const contentNode = (node.content || []).find(
          (c: any) => c.type === 'detailsContent'
        );
        const summary = renderInlineNodes(summaryNode?.content).trim() || 'Toggle';
        const body = renderBlockNodes(contentNode?.content, '').trim();
        blocks.push(
          `<details>\n<summary>${summary}</summary>\n\n${body}\n\n</details>`
        );
        break;
      }
      case 'codeBlock': {
        const lang = String(node.attrs?.language || '');
        const text = (node.content || []).map((c: any) => c.text || '').join('');
        blocks.push(`\`\`\`${lang}\n${text}\n\`\`\``);
        break;
      }
      case 'blockMath': {
        const latex = String(node.attrs?.latex || '').trim();
        blocks.push(`$$\n${latex}\n$$`);
        break;
      }
      case 'table': {
        blocks.push(renderTableMarkdown(node));
        break;
      }
      case 'horizontalRule': {
        blocks.push('---');
        break;
      }
      case 'image': {
        const src = String(node.attrs?.src || '').trim();
        const alt = String(node.attrs?.alt || 'Hình ảnh').trim();
        if (src && !/^data:/i.test(src)) {
          blocks.push(`![${alt}](${src})`);
        }
        break;
      }
      case 'flashcard': {
        const label = String(node.attrs?.label || 'Ôn tập');
        const front = String(node.attrs?.front || '').trim();
        const back = String(node.attrs?.back || '').trim();
        blocks.push(
          `> 🃏 **Flashcard (${label})**\n> **Câu hỏi:** ${front}\n> **Đáp án:** ${back}`
        );
        break;
      }
      case 'mermaidDiagram': {
        const code = String(node.attrs?.code || '').trim();
        blocks.push(`\`\`\`mermaid\n${code}\n\`\`\``);
        break;
      }
      default: {
        const fallback = renderBlockNodes(node.content, indent);
        if (fallback) blocks.push(fallback);
        break;
      }
    }
  }

  return blocks.filter((b) => b !== undefined).join('\n\n');
}

export function tiptapDocToMarkdown(
  doc: TiptapDocJson,
  meta?: { title?: string; tags?: string[]; summary?: string }
): string {
  const parts: string[] = [];
  if (meta?.title?.trim()) {
    parts.push(`# ${meta.title.trim()}`);
  }
  if (meta?.tags && meta.tags.length > 0) {
    parts.push(meta.tags.map((t) => `#${t}`).join(' '));
  }
  if (meta?.summary?.trim()) {
    parts.push(`> ${meta.summary.trim()}`);
  }
  const body = renderBlockNodes(doc.content, '');
  if (body) parts.push(body);
  return parts.join('\n\n').trim() + '\n';
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'tai-lieu';
}

export function exportPageToMarkdown(
  page: Page,
  overrideTitle?: string,
  overrideDocJson?: TiptapDocJson
): void {
  const doc = overrideDocJson ?? resolveInitialTiptapDoc(page);
  const title = (overrideTitle ?? page.title ?? '').trim() || 'Không tiêu đề';
  const md = tiptapDocToMarkdown(doc, {
    title,
    tags: page.tags,
    summary: page.summary,
  });

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(title)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
