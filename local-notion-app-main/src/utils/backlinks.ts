// src/utils/backlinks.ts
import {
  extractTextFromPage,
  type Goal,
  type JournalEntry,
  type Page,
  type PersonContact,
  type QuickNote,
  type TaskItem,
  type WhiteboardMeta,
} from '../db';

export type LinkTargetKind = 'page' | 'person' | 'goal' | 'whiteboard';

export interface LinkTarget {
  kind: LinkTargetKind;
  id: number;
  title: string;
  badge: string;
}

export interface BacklinkRef {
  sourceKind: 'journal' | 'task' | 'quickNote' | 'page';
  sourceId: string;
  sourceLabel: string;
  snippet: string;
  pageId?: number;
}

export function normalizeLinkKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Trích xuất toàn bộ chuỗi nằm trong cú pháp [[Tên đối tượng]] (loại trùng).
 */
export function extractWikiLinks(text: string): string[] {
  if (!text) return [];
  const regex = /\[\[([^\[\]]{1,120})\]\]/g;
  const seen = new Set<string>();
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const label = match[1].trim();
    const key = normalizeLinkKey(label);
    if (label && !seen.has(key)) {
      seen.add(key);
      results.push(label);
    }
  }
  return results;
}

export function buildAllLinkTargets(data: {
  pages: Page[];
  people: PersonContact[];
  goals: Goal[];
  whiteboards: WhiteboardMeta[];
}): LinkTarget[] {
  const targets: LinkTarget[] = [];
  for (const p of data.pages) {
    if (p.id && p.title.trim()) {
      targets.push({
        kind: 'page',
        id: p.id,
        title: p.title.trim(),
        badge: '📄 Tài liệu',
      });
    }
  }
  for (const person of data.people) {
    if (person.id && person.name.trim()) {
      targets.push({
        kind: 'person',
        id: person.id,
        title: person.name.trim(),
        badge: '👤 CRM',
      });
    }
  }
  for (const g of data.goals) {
    if (g.id && g.title.trim()) {
      targets.push({
        kind: 'goal',
        id: g.id,
        title: g.title.trim(),
        badge: '🎯 Mục tiêu',
      });
    }
  }
  for (const wb of data.whiteboards) {
    if (wb.id && wb.title.trim()) {
      targets.push({
        kind: 'whiteboard',
        id: wb.id,
        title: wb.title.trim(),
        badge: '🎨 Bảng trắng',
      });
    }
  }
  return targets;
}

export function resolveWikiLink(
  rawLabel: string,
  targets: LinkTarget[]
): LinkTarget | null {
  const key = normalizeLinkKey(rawLabel);
  if (!key) return null;
  const exact = targets.find((t) => normalizeLinkKey(t.title) === key);
  if (exact) return exact;
  return (
    targets.find((t) => normalizeLinkKey(t.title).includes(key)) ?? null
  );
}

function makeSnippet(text: string, needle: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const idx = clean.toLowerCase().indexOf(needle.toLowerCase());
  if (idx < 0) return clean.slice(0, 100);
  const start = Math.max(0, idx - 32);
  const end = Math.min(clean.length, idx + needle.length + 52);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

/**
 * Tìm tất cả các nơi (Nhật ký, Công việc, Ghi chú nhanh, Trang tài liệu khác)
 * đang nhắc đến `[[targetTitle]]`.
 */
export function findBacklinksForTitle(
  targetTitle: string,
  excludePageId: number | null,
  sources: {
    journals: JournalEntry[];
    tasks: TaskItem[];
    quickNotes: QuickNote[];
    pages: Page[];
  }
): BacklinkRef[] {
  const key = normalizeLinkKey(targetTitle);
  if (!key || key.length < 2) return [];

  const refs: BacklinkRef[] = [];

  for (const j of sources.journals) {
    if (j.isLocked) continue;
    const inboxText = (j.inboxItems || []).map((i) => i.text).join(' ');
    const combined = `${j.highlights || ''} ${j.content || ''} ${inboxText}`;
    const links = extractWikiLinks(combined);
    if (links.some((l) => normalizeLinkKey(l) === key)) {
      refs.push({
        sourceKind: 'journal',
        sourceId: `journal-${j.id}`,
        sourceLabel: `Nhật ký ${j.date}`,
        snippet: makeSnippet(combined, `[[${targetTitle}]]`),
      });
    }
  }

  for (const t of sources.tasks) {
    const combined = `${t.title || ''} ${t.note || ''}`;
    const links = extractWikiLinks(combined);
    if (links.some((l) => normalizeLinkKey(l) === key)) {
      refs.push({
        sourceKind: 'task',
        sourceId: `task-${t.id}`,
        sourceLabel: `Việc: ${t.title}`,
        snippet: makeSnippet(combined, `[[${targetTitle}]]`),
      });
    }
  }

  for (const qn of sources.quickNotes) {
    const links = extractWikiLinks(qn.text || '');
    if (links.some((l) => normalizeLinkKey(l) === key)) {
      refs.push({
        sourceKind: 'quickNote',
        sourceId: `qn-${qn.id}`,
        sourceLabel: 'Ghi chú nhanh',
        snippet: qn.text,
      });
    }
  }

  for (const p of sources.pages) {
    if (excludePageId !== null && p.id === excludePageId) continue;
    if (p.isLocked) continue;
    const combined = extractTextFromPage(p);
    const links = extractWikiLinks(combined);
    if (links.some((l) => normalizeLinkKey(l) === key)) {
      refs.push({
        sourceKind: 'page',
        sourceId: `page-${p.id}`,
        sourceLabel: `Trang: ${p.title}`,
        snippet: makeSnippet(combined, `[[${targetTitle}]]`),
        pageId: p.id,
      });
    }
  }

  return refs;
}
