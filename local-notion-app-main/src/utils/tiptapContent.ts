import type { Page, TiptapDocJson } from '../db';

export interface LegacyGoogleDocRef {
  docId: string;
  title: string;
  url: string;
}

export const EMPTY_TIPTAP_DOC: TiptapDocJson = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

// Ngưỡng an toàn cho giới hạn 1 MiB/document của Firestore
export const MAX_PAGE_WARN_BYTES = 700 * 1024;
export const MAX_PAGE_HARD_BYTES = 950 * 1024;

export function isTiptapDocJson(val: unknown): val is TiptapDocJson {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    !Array.isArray(val) &&
    (val as Record<string, unknown>).type === 'doc'
  );
}

export function extractLegacyGoogleDoc(
  page?: Pick<Page, 'content' | 'googleDocId' | 'googleDocUrl' | 'googleDocTitle'> | null
): LegacyGoogleDocRef | null {
  if (!page) return null;

  if (page.googleDocId || page.googleDocUrl) {
    let docId = (page.googleDocId || '').trim();
    const rawUrl = (page.googleDocUrl || '').trim();
    if (!docId && rawUrl) {
      const m = rawUrl.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
      if (m) docId = m[1];
    }
    if (docId || rawUrl) {
      return {
        docId: docId || 'legacy',
        title: (page.googleDocTitle || '').trim() || 'Tài liệu Google Docs cũ',
        url:
          rawUrl ||
          `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`,
      };
    }
  }

  if (Array.isArray(page.content)) {
    const found = page.content.find(
      (b) => b && typeof b === 'object' && b.type === 'googleDoc' && b.props?.docId
    );
    if (found) {
      const docId = String(found.props.docId);
      return {
        docId,
        title: String(found.props.title || 'Tài liệu Google Docs cũ'),
        url: String(
          found.props.url ||
            `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`
        ),
      };
    }
  }

  return null;
}

export function extractTextFromTiptapNode(node: any): string {
  if (!node || typeof node !== 'object') return '';
  const parts: string[] = [];

  if (typeof node.text === 'string') {
    parts.push(node.text);
  }
  if (typeof node.attrs?.latex === 'string' && node.attrs.latex.trim()) {
    parts.push(node.attrs.latex.trim());
  }
  if (typeof node.attrs?.front === 'string' && node.attrs.front.trim()) {
    parts.push(node.attrs.front.trim());
  }
  if (typeof node.attrs?.back === 'string' && node.attrs.back.trim()) {
    parts.push(node.attrs.back.trim());
  }
  if (typeof node.attrs?.code === 'string' && node.attrs.code.trim()) {
    parts.push(node.attrs.code.trim());
  }

  if (Array.isArray(node.content)) {
    const childTexts = node.content
      .map((child: any) => extractTextFromTiptapNode(child))
      .filter(Boolean);
    if (childTexts.length > 0) {
      const isInlineParent =
        node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'detailsSummary' ||
        node.type === 'codeBlock';
      parts.push(childTexts.join(isInlineParent ? '' : '\n'));
    }
  }

  return parts.join(' ').trim();
}

export function countWordsAndReadingTime(text: string): {
  wordCount: number;
  readingMinutes: number;
} {
  const cleaned = text.trim();
  if (!cleaned) {
    return { wordCount: 0, readingMinutes: 0 };
  }
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const wordCount = tokens.length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));
  return { wordCount, readingMinutes };
}

function mapLegacyInlineContent(inline: any): Record<string, any>[] {
  if (typeof inline === 'string') {
    return inline ? [{ type: 'text', text: inline }] : [];
  }
  if (!Array.isArray(inline)) return [];

  const result: Record<string, any>[] = [];
  for (const item of inline) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'link' && typeof item.href === 'string') {
      const inner = Array.isArray(item.content) ? item.content : [{ text: item.href }];
      for (const c of inner) {
        const text = typeof c?.text === 'string' ? c.text : item.href;
        if (!text) continue;
        result.push({
          type: 'text',
          text,
          marks: [{ type: 'link', attrs: { href: item.href } }],
        });
      }
      continue;
    }
    const text = typeof item.text === 'string' ? item.text : '';
    if (!text) continue;
    const marks: Record<string, any>[] = [];
    const s = item.styles || {};
    if (s.bold) marks.push({ type: 'bold' });
    if (s.italic) marks.push({ type: 'italic' });
    if (s.underline) marks.push({ type: 'underline' });
    if (s.strike) marks.push({ type: 'strike' });
    if (s.code) marks.push({ type: 'code' });
    result.push(marks.length > 0 ? { type: 'text', text, marks } : { type: 'text', text });
  }
  return result;
}

/**
 * Chuyển đổi an toàn dữ liệu BlockNote cũ (nếu còn từ bản backup cũ) sang Tiptap JSON.
 * Nếu trang chỉ chứa googleDoc cũ hoặc rỗng, trả về document trống để người dùng bắt đầu viết.
 */
export function legacyContentToTiptapDoc(content?: any[]): TiptapDocJson {
  if (!Array.isArray(content) || content.length === 0) {
    return EMPTY_TIPTAP_DOC;
  }

  const nodes: Record<string, any>[] = [];

  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'googleDoc') continue;

    if (block.type === 'heading') {
      const level = Math.min(Math.max(Number(block.props?.level) || 1, 1), 3);
      const inline = mapLegacyInlineContent(block.content);
      nodes.push({
        type: 'heading',
        attrs: { level },
        ...(inline.length > 0 ? { content: inline } : {}),
      });
    } else if (block.type === 'codeBlock') {
      const inline = mapLegacyInlineContent(block.content);
      const text = inline.map((n) => n.text || '').join('');
      nodes.push({
        type: 'codeBlock',
        attrs: { language: block.props?.language || null },
        ...(text ? { content: [{ type: 'text', text }] } : {}),
      });
    } else if (block.type === 'math' && block.props?.formula) {
      nodes.push({
        type: 'blockMath',
        attrs: { latex: String(block.props.formula) },
      });
    } else if (block.type === 'callout') {
      const inline = mapLegacyInlineContent(block.content);
      nodes.push({
        type: 'callout',
        attrs: {
          icon: block.props?.icon || '💡',
          tone: 'teal',
        },
        content: [
          {
            type: 'paragraph',
            ...(inline.length > 0 ? { content: inline } : {}),
          },
        ],
      });
    } else if (block.type === 'bulletListItem') {
      const inline = mapLegacyInlineContent(block.content);
      nodes.push({
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              { type: 'paragraph', ...(inline.length > 0 ? { content: inline } : {}) },
            ],
          },
        ],
      });
    } else if (block.type === 'numberedListItem') {
      const inline = mapLegacyInlineContent(block.content);
      nodes.push({
        type: 'orderedList',
        content: [
          {
            type: 'listItem',
            content: [
              { type: 'paragraph', ...(inline.length > 0 ? { content: inline } : {}) },
            ],
          },
        ],
      });
    } else if (block.type === 'checkListItem') {
      const inline = mapLegacyInlineContent(block.content);
      nodes.push({
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: Boolean(block.props?.checked) },
            content: [
              { type: 'paragraph', ...(inline.length > 0 ? { content: inline } : {}) },
            ],
          },
        ],
      });
    } else {
      const inline = mapLegacyInlineContent(block.content);
      if (inline.length > 0) {
        nodes.push({
          type: 'paragraph',
          content: inline,
        });
      }
    }

    if (Array.isArray(block.children) && block.children.length > 0) {
      const nested = legacyContentToTiptapDoc(block.children);
      if (Array.isArray(nested.content)) {
        nodes.push(...nested.content);
      }
    }
  }

  return nodes.length > 0 ? { type: 'doc', content: nodes } : EMPTY_TIPTAP_DOC;
}

export function resolveInitialTiptapDoc(
  page?: Pick<Page, 'docJson' | 'content'> | null
): TiptapDocJson {
  if (page && isTiptapDocJson(page.docJson)) {
    return page.docJson;
  }
  return legacyContentToTiptapDoc(page?.content);
}

/**
 * Loại bỏ mọi ảnh/dữ liệu base64 (data:...) trước khi lưu để tránh phình vượt trần 1 MiB/doc Firestore.
 */
export function sanitizeTiptapJson(doc: TiptapDocJson): {
  doc: TiptapDocJson;
  strippedBase64Count: number;
} {
  let strippedBase64Count = 0;

  const walk = (node: any): any | null => {
    if (!node || typeof node !== 'object') return node;

    if (node.type === 'image') {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src.trim() : '';
      if (!src || /^data:/i.test(src)) {
        strippedBase64Count += 1;
        return null;
      }
    }

    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(node)) {
      if (value === undefined) continue;
      if (key === 'content' && Array.isArray(value)) {
        const nextChildren = value
          .map((child) => walk(child))
          .filter((child) => child !== null);
        cleaned.content = nextChildren;
      } else if (key === 'attrs' && value && typeof value === 'object') {
        const cleanAttrs: Record<string, any> = {};
        for (const [ak, av] of Object.entries(value)) {
          if (av === undefined) continue;
          if (typeof av === 'string' && /^data:image\//i.test(av.trim())) {
            strippedBase64Count += 1;
            continue;
          }
          cleanAttrs[ak] = av;
        }
        cleaned.attrs = cleanAttrs;
      } else {
        cleaned[key] = value;
      }
    }
    return cleaned;
  };

  const walked = walk(doc);
  if (!isTiptapDocJson(walked) || !Array.isArray(walked.content) || walked.content.length === 0) {
    return { doc: EMPTY_TIPTAP_DOC, strippedBase64Count };
  }
  return { doc: walked, strippedBase64Count };
}

export function getJsonByteSize(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
}

/**
 * Tạo chuỗi tóm tắt nhanh (FNV-1a 32-bit + length) để so sánh bản vừa tự lưu,
 * tránh vòng lặp useLiveQuery/Firestore gọi setContent() ghi đè ngược vào editor.
 */
export function computeDocDigest(doc: TiptapDocJson): string {
  const serialized = JSON.stringify(doc);
  let hash = 2166136261;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${serialized.length}:${(hash >>> 0).toString(36)}`;
}
