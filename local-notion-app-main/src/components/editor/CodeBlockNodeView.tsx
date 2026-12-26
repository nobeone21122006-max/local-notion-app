import React, { useState } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Check, Copy } from 'lucide-react';

const CODE_LANGUAGES: Array<{ value: string; label: string }> = [
  { value: '', label: 'Tự động' },
  { value: 'python', label: 'Python' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'cpp', label: 'C++' },
  { value: 'c', label: 'C' },
  { value: 'java', label: 'Java' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash / Shell' },
  { value: 'json', label: 'JSON' },
  { value: 'xml', label: 'HTML / XML' },
  { value: 'css', label: 'CSS' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'plaintext', label: 'Plain Text' },
];

export function CodeBlockNodeView({
  node,
  updateAttributes,
}: NodeViewProps) {
  const [copied, setCopied] = useState(false);
  const language = String(node.attrs.language || '');

  const handleCopy = async () => {
    const text = node.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <NodeViewWrapper className="ed-code-block">
      <div className="ed-code-header" contentEditable={false}>
        <span className="ed-code-title">Code</span>
        <div className="ed-code-actions">
          <select
            className="ed-code-lang-select"
            value={language}
            onChange={(e) =>
              updateAttributes({ language: e.target.value || null })
            }
            aria-label="Chọn ngôn ngữ lập trình"
          >
            {CODE_LANGUAGES.map((lang) => (
              <option key={lang.value || 'auto'} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`ed-code-copy-btn ${copied ? 'copied' : ''}`}
            onClick={() => void handleCopy()}
            title="Sao chép đoạn code"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
          </button>
        </div>
      </div>
      <pre className="ed-code-pre">
        <NodeViewContent className="ed-code-content" />
      </pre>
    </NodeViewWrapper>
  );
}
