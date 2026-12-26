import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Image as ImageIcon,
  Link2,
  Loader2,
  X,
} from 'lucide-react';
import { uploadAttachmentToDrive } from '../../services/googleDriveStorage';

interface ImageInsertPopoverProps {
  isOpen: boolean;
  initialFile?: File | null;
  onClose: () => void;
  onInsert: (attrs: { src: string; alt?: string; title?: string }) => void;
}

export function ImageInsertPopover({
  isOpen,
  initialFile,
  onClose,
  onInsert,
}: ImageInsertPopoverProps) {
  const [tab, setTab] = useState<'drive' | 'url'>('drive');
  const [urlInput, setUrlInput] = useState('');
  const [altInput, setAltInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setUrlInput('');
    setAltInput(initialFile?.name.replace(/\.[^.]+$/, '') || '');
    if (initialFile) {
      setTab('drive');
    }
  }, [isOpen, initialFile]);

  if (!isOpen) return null;

  const handleUploadFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP, GIF, SVG...).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Ảnh vượt quá 15 MB. Hãy nén nhẹ trước khi tải lên Drive.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadAttachmentToDrive(file);
      const embedUrl = `https://drive.google.com/thumbnail?id=${encodeURIComponent(
        uploaded.id
      )}&sz=w1600`;
      onInsert({
        src: embedUrl,
        alt: altInput.trim() || uploaded.name || 'Hình ảnh',
        title: uploaded.webViewLink,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải ảnh lên Google Drive. Hãy thử lại hoặc dùng tab URL ảnh.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) {
      setError('Hãy dán đường dẫn ảnh (https://...).');
      return;
    }
    if (/^data:/i.test(raw)) {
      setError(
        'Không hỗ trợ dán ảnh base64 (data:image/...) để tránh vượt trần 1 MiB của Firestore. Hãy tải ảnh lên Google Drive hoặc dùng link HTTPS.'
      );
      return;
    }
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setError('Đường dẫn ảnh phải bắt đầu bằng https:// hoặc http://.');
        return;
      }
      onInsert({
        src: parsed.toString(),
        alt: altInput.trim() || 'Hình ảnh',
      });
      onClose();
    } catch {
      setError('URL ảnh không hợp lệ.');
    }
  };

  return (
    <div className="ed-math-modal-backdrop" onClick={onClose}>
      <div className="ed-math-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ed-math-modal-head">
          <span className="ed-math-modal-title">
            <ImageIcon size={15} />
            Chèn hình ảnh (Không Base64)
          </span>
          <button type="button" className="icon-btn" onClick={onClose} title="Đóng">
            <X size={15} />
          </button>
        </div>

        <div className="ed-image-tabs">
          <button
            type="button"
            className={`ed-image-tab ${tab === 'drive' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('drive');
              setError(null);
            }}
          >
            <CloudUpload size={13} />
            Tải lên Google Drive (15 GB)
          </button>
          <button
            type="button"
            className={`ed-image-tab ${tab === 'url' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('url');
              setError(null);
            }}
          >
            <Link2 size={13} />
            Dán URL HTTPS
          </button>
        </div>

        <div className="ed-flashcard-field">
          <label>Chú thích ảnh (tuỳ chọn)</label>
          <input
            type="text"
            value={altInput}
            onChange={(e) => setAltInput(e.target.value)}
            placeholder="Ví dụ: Đồ thị hàm tuần hoàn chuỗi Fourier..."
          />
        </div>

        {tab === 'drive' ? (
          <div className="ed-image-drive-box">
            <p className="ed-image-hint">
              Ảnh sẽ được lưu vào thư mục <code>LocalNotion_Storage/Attachments</code> trên Google Drive của bạn — không làm nặng Firestore.
            </p>
            {initialFile ? (
              <div className="ed-image-pending-file">
                <span>
                  Tệp sẵn sàng: <strong>{initialFile.name}</strong> (
                  {(initialFile.size / 1024).toFixed(1)} KB)
                </span>
                <button
                  type="button"
                  className="ed-btn-primary"
                  disabled={uploading}
                  onClick={() => void handleUploadFile(initialFile)}
                >
                  {uploading ? (
                    <>
                      <Loader2 size={13} className="ed-spin" /> Đang tải lên Drive...
                    </>
                  ) : (
                    <>
                      <CloudUpload size={13} /> Tải lên &amp; Chèn ảnh
                    </>
                  )}
                </button>
              </div>
            ) : (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="ed-btn-primary"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? (
                    <>
                      <Loader2 size={13} className="ed-spin" /> Đang tải lên Drive...
                    </>
                  ) : (
                    <>
                      <CloudUpload size={13} /> Chọn ảnh từ máy để tải lên Drive
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        ) : (
          <form className="ed-image-url-form" onSubmit={handleSubmitUrl}>
            <div className="ed-flashcard-field">
              <label>Đường dẫn ảnh HTTPS</label>
              <input
                type="url"
                autoFocus
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setError(null);
                }}
                placeholder="https://example.com/hinh-anh.png"
              />
            </div>
            <div className="ed-math-modal-footer">
              <span className="ed-math-shortcut-hint">
                Chỉ lưu URL nhẹ vào tài liệu
              </span>
              <div className="ed-math-footer-right">
                <button type="button" className="ed-btn-ghost" onClick={onClose}>
                  Hủy
                </button>
                <button type="submit" className="ed-btn-primary">
                  <Check size={13} /> Chèn ảnh
                </button>
              </div>
            </div>
          </form>
        )}

        {error && <div className="ed-math-preview-err">{error}</div>}
      </div>
    </div>
  );
}
