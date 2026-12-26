import React from 'react';
import { ExternalLink, FileText, Unlink } from 'lucide-react';
import type { LegacyGoogleDocRef } from '../../utils/tiptapContent';

interface LegacyGoogleDocBannerProps {
  doc: LegacyGoogleDocRef;
  onDetach?: () => void;
}

export function LegacyGoogleDocBanner({
  doc,
  onDetach,
}: LegacyGoogleDocBannerProps) {
  const handleDetach = () => {
    if (!onDetach) return;
    const ok = window.confirm(
      `Gỡ liên kết tới file Google Docs "${doc.title}" khỏi trang này?\n(File gốc trên Google Drive của bạn vẫn còn nguyên, không bị xóa.)`
    );
    if (ok) {
      onDetach();
    }
  };

  return (
    <div className="ed-legacy-gdoc-banner">
      <div className="ed-legacy-gdoc-info">
        <span className="ed-legacy-gdoc-icon">
          <FileText size={15} />
        </span>
        <div className="ed-legacy-gdoc-text">
          <div className="ed-legacy-gdoc-title">
            Liên kết Google Docs cũ: <strong>{doc.title}</strong>
          </div>
          <div className="ed-legacy-gdoc-sub">
            Dữ liệu gốc vẫn được giữ an toàn — mở ở tab mới để xem hoặc sao chép sang trình soạn thảo bên dưới.
          </div>
        </div>
      </div>

      <div className="ed-legacy-gdoc-actions">
        <a
          href={doc.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ed-legacy-gdoc-open-btn"
        >
          <ExternalLink size={13} />
          Mở Google Docs
        </a>
        {onDetach && (
          <button
            type="button"
            className="ed-legacy-gdoc-detach-btn"
            onClick={handleDetach}
            title="Ẩn/gỡ liên kết Google Docs cũ sau khi đã chuyển xong nội dung"
          >
            <Unlink size={13} />
            Gỡ liên kết
          </button>
        )}
      </div>
    </div>
  );
}
