// src/components/WikiLinksBar.tsx
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link2, PlusCircle } from 'lucide-react';
import { db } from '../db';
import {
  buildAllLinkTargets,
  extractWikiLinks,
  resolveWikiLink,
  type LinkTarget,
} from '../utils/backlinks';

interface WikiLinksBarProps {
  text: string;
  onJumpTarget: (target: LinkTarget) => void;
  onCreatePageFromLink?: (title: string) => void;
  compact?: boolean;
}

export function WikiLinksBar({
  text,
  onJumpTarget,
  onCreatePageFromLink,
  compact = false,
}: WikiLinksBarProps) {
  const links = useMemo(() => extractWikiLinks(text), [text]);
  const pages = useLiveQuery(() => db.pages.toArray()) ?? [];
  const people = useLiveQuery(() => db.people.toArray()) ?? [];
  const goals = useLiveQuery(() => db.goals.toArray()) ?? [];
  const whiteboards = useLiveQuery(() => db.whiteboards.toArray()) ?? [];

  const targets = useMemo(
    () => buildAllLinkTargets({ pages, people, goals, whiteboards }),
    [pages, people, goals, whiteboards]
  );

  if (links.length === 0) return null;

  return (
    <div className={`wikilinks-bar ${compact ? 'compact' : ''}`}>
      <span className="wikilinks-label">
        <Link2 size={12} /> Liên kết [[...]]:
      </span>
      {links.map((label) => {
        const resolved = resolveWikiLink(label, targets);
        if (resolved) {
          return (
            <button
              key={label}
              type="button"
              className={`wikilink-chip resolved kind-${resolved.kind}`}
              onClick={() => onJumpTarget(resolved)}
              title={`Mở ${resolved.badge}: ${resolved.title}`}
            >
              <span>{resolved.badge.split(' ')[0]}</span>
              <span>{resolved.title}</span>
            </button>
          );
        }
        return (
          <button
            key={label}
            type="button"
            className="wikilink-chip unresolved"
            onClick={() => onCreatePageFromLink?.(label)}
            title={`Chưa có trang "${label}" — bấm để tạo trang mới`}
          >
            <PlusCircle size={11} />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
