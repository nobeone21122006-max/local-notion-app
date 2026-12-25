// src/components/AiSafeText.tsx
// Hiển thị câu trả lời từ AI hoàn toàn bằng React nodes (KHÔNG dùng dangerouslySetInnerHTML)
// để đảm bảo an toàn XSS 100% trước prompt injection / nội dung không tin cậy.

import React, { useMemo } from 'react';

interface AiSafeTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { kind: 'text'; content: string }
  | { kind: 'code'; lang: string; content: string };

function splitCodeBlocks(raw: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        kind: 'text',
        content: raw.slice(lastIndex, match.index),
      });
    }
    segments.push({
      kind: 'code',
      lang: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    segments.push({ kind: 'text', content: raw.slice(lastIndex) });
  }
  return segments;
}

function renderInlineSafe(line: string, keyPrefix: string): React.ReactNode[] {
  // Chỉ parse **bold** và `inline code` bằng React elements thuần (auto-escaped)
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = tokenRegex.exec(line)) !== null) {
    if (m.index > last) {
      nodes.push(line.slice(last, m.index));
    }
    const token = m[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`}>{token.slice(2, -2)}</strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`${keyPrefix}-c-${idx++}`} className="ai-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    }
    last = tokenRegex.lastIndex;
  }

  if (last < line.length) {
    nodes.push(line.slice(last));
  }
  return nodes;
}

export function AiSafeText({ text, className }: AiSafeTextProps) {
  const segments = useMemo(() => splitCodeBlocks(text || ''), [text]);

  return (
    <div className={`ai-safe-text ${className || ''}`}>
      {segments.map((seg, sIdx) => {
        if (seg.kind === 'code') {
          return (
            <pre key={`code-${sIdx}`} className="ai-code-block">
              {seg.lang && <span className="ai-code-lang">{seg.lang}</span>}
              <code>{seg.content}</code>
            </pre>
          );
        }

        const lines = seg.content.split('\n');
        return (
          <React.Fragment key={`txt-${sIdx}`}>
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={`br-${sIdx}-${lIdx}`} className="ai-line-gap" />;
              }
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <div key={`h-${sIdx}-${lIdx}`} className="ai-heading-line">
                    {renderInlineSafe(
                      trimmed.replace(/^#{1,3}\s+/, ''),
                      `h-${sIdx}-${lIdx}`
                    )}
                  </div>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={`li-${sIdx}-${lIdx}`} className="ai-bullet-line">
                    <span className="ai-bullet-dot">•</span>
                    <span>
                      {renderInlineSafe(
                        trimmed.replace(/^[-*•]\s+/, ''),
                        `li-${sIdx}-${lIdx}`
                      )}
                    </span>
                  </div>
                );
              }
              return (
                <p key={`p-${sIdx}-${lIdx}`} className="ai-para-line">
                  {renderInlineSafe(line, `p-${sIdx}-${lIdx}`)}
                </p>
              );
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
}
