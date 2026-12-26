import React from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';

export type CalloutTone = 'teal' | 'amber' | 'blue' | 'coral' | 'purple';

const CALLOUT_PRESETS: Array<{ icon: string; tone: CalloutTone; label: string }> = [
  { icon: '💡', tone: 'teal', label: 'Mẹo / Ý tưởng' },
  { icon: '⚠️', tone: 'amber', label: 'Lưu ý / Cảnh báo' },
  { icon: '📘', tone: 'blue', label: 'Định nghĩa / Ghi nhớ' },
  { icon: '🔥', tone: 'coral', label: 'Bẫy thường gặp' },
  { icon: '✨', tone: 'purple', label: 'Tổng kết' },
];

export function CalloutNodeView({ node, updateAttributes }: NodeViewProps) {
  const icon = String(node.attrs.icon || '💡');
  const tone = (node.attrs.tone || 'teal') as CalloutTone;

  const handleCyclePreset = () => {
    const idx = CALLOUT_PRESETS.findIndex((p) => p.tone === tone);
    const next = CALLOUT_PRESETS[(idx + 1) % CALLOUT_PRESETS.length];
    updateAttributes({ icon: next.icon, tone: next.tone });
  };

  return (
    <NodeViewWrapper
      className={`ed-callout ed-callout--${tone}`}
      data-callout-tone={tone}
    >
      <button
        type="button"
        className="ed-callout-icon-btn"
        contentEditable={false}
        onClick={handleCyclePreset}
        title="Bấm để đổi kiểu Callout (Mẹo / Lưu ý / Định nghĩa / Bẫy / Tổng kết)"
      >
        {icon}
      </button>
      <NodeViewContent className="ed-callout-body" />
    </NodeViewWrapper>
  );
}
