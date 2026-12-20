// src/components/DriveSyncWidget.tsx
import React, { useRef, useState } from 'react';
import {
  HardDrive,
  Upload,
  Download,
  Loader2,
  FolderOpen,
  Paperclip,
  ExternalLink,
  Trash2,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  backupDatabaseToDrive,
  deleteDriveAttachment,
  DriveAttachmentItem,
  formatBytes,
  getLocalLastBackupTime,
  listDriveAttachments,
  restoreDatabaseFromDrive,
  uploadAttachmentToDrive,
} from '../services/googleDriveStorage';

export function DriveSyncWidget() {
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [lastBackup, setLastBackup] = useState<number | null>(() =>
    getLocalLastBackupTime()
  );

  // State cho modal Kho tệp Drive (lưu file nặng PDF/ảnh/slide ngoài Firestore)
  const [vaultOpen, setVaultOpen] = useState(false);
  const [files, setFiles] = useState<DriveAttachmentItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleBackup = async () => {
    setBusy('backup');
    setIsError(false);
    setStatusMsg('Đang sao lưu lên Drive...');
    try {
      const info = await backupDatabaseToDrive();
      setLastBackup(Date.now());
      setStatusMsg(`Đã lưu (${formatBytes(info.sizeBytes)})`);
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : 'Lỗi sao lưu Drive');
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async () => {
    setBusy('restore');
    setIsError(false);
    setStatusMsg('Đang gộp dữ liệu từ Drive...');
    try {
      const res = await restoreDatabaseFromDrive('merge');
      setStatusMsg(`Đã gộp ${res.recordsApplied} mục mới`);
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : 'Lỗi khôi phục Drive');
    } finally {
      setBusy(null);
    }
  };

  const loadFiles = async () => {
    setLoadingFiles(true);
    setVaultError(null);
    try {
      const list = await listDriveAttachments();
      setFiles(list);
    } catch (err) {
      setVaultError(
        err instanceof Error ? err.message : 'Không tải được kho tệp Drive'
      );
    } finally {
      setLoadingFiles(false);
    }
  };

  const openVault = () => {
    setVaultOpen(true);
    void loadFiles();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (!selected) return;

    setUploadingFile(true);
    setVaultError(null);
    try {
      const uploaded = await uploadAttachmentToDrive(selected);
      setFiles((prev) => [uploaded, ...prev]);
    } catch (err) {
      setVaultError(
        err instanceof Error ? err.message : 'Tải tệp lên Drive thất bại'
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleDeleteFile = async (item: DriveAttachmentItem) => {
    if (!window.confirm(`Xóa tệp "${item.name}" khỏi Google Drive?`)) return;
    setVaultError(null);
    try {
      await deleteDriveAttachment(item.id);
      setFiles((prev) => prev.filter((f) => f.id !== item.id));
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Không xóa được tệp');
    }
  };

  const lastBackupText = lastBackup
    ? `Lưu gần nhất: ${new Date(lastBackup).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })} ${new Date(lastBackup).toLocaleDateString('vi-VN')}`
    : 'Google Drive (15 GB)';

  return (
    <>
      <div className="cloud-sync-box">
        <div className="cloud-sync-row" style={{ marginBottom: 4 }}>
          <HardDrive size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span className="cloud-sync-msg" title={statusMsg || lastBackupText}>
            {statusMsg ? (
              <span style={{ color: isError ? '#dc2626' : 'var(--text)' }}>
                {statusMsg}
              </span>
            ) : (
              'Drive Backup & Kho tệp'
            )}
          </span>
        </div>

        <div className="cloud-sync-email" style={{ marginBottom: 6 }}>
          {lastBackupText}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
          <button
            type="button"
            className="footer-btn"
            disabled={busy !== null}
            onClick={() => void handleBackup()}
            title="Sao lưu toàn bộ dữ liệu Dexie lên Google Drive"
          >
            {busy === 'backup' ? (
              <Loader2 size={12} />
            ) : (
              <Upload size={12} />
            )}
            Sao lưu
          </button>

          <button
            type="button"
            className="footer-btn"
            disabled={busy !== null}
            onClick={() => void handleRestore()}
            title="Tải bản sao lưu trên Drive và gộp thông minh (chỉ lấy bản mới hơn)"
          >
            {busy === 'restore' ? (
              <Loader2 size={12} />
            ) : (
              <Download size={12} />
            )}
            Gộp về
          </button>
        </div>

        <button
          type="button"
          className="footer-btn full-width"
          style={{ marginTop: 5 }}
          onClick={openVault}
          title="Lưu và mở các tệp nặng (PDF, ảnh, slide...) trên Google Drive"
        >
          <FolderOpen size={12} />
          Kho tệp Drive (PDF, Ảnh...)
        </button>
      </div>

      {vaultOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setVaultOpen(false)}
          style={{ zIndex: 9999 }}
        >
          <div
            className="event-modal notion-modal"
            style={{ width: 540 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Paperclip size={16} />
                Kho tệp nặng trên Google Drive
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setVaultOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <p className="muted-hint" style={{ fontSize: 12.5 }}>
              Tệp tải lên được lưu trong thư mục{' '}
              <code>LocalNotion_Storage/Attachments</code> trên Google Drive của
              bạn, không tốn dung lượng Firestore.
            </p>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                ref={fileInputRef}
                type="file"
                style={{ display: 'none' }}
                onChange={(e) => void handleFileSelected(e)}
              />
              <button
                type="button"
                className="cal-btn primary"
                disabled={uploadingFile}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadingFile ? <Loader2 size={14} /> : <Upload size={14} />}
                {uploadingFile ? 'Đang tải lên Drive...' : 'Tải tệp lên Drive'}
              </button>

              <button
                type="button"
                className="cal-btn"
                disabled={loadingFiles}
                onClick={() => void loadFiles()}
              >
                <RefreshCw size={14} />
                Làm mới
              </button>
            </div>

            {vaultError && (
              <div
                style={{
                  fontSize: 12,
                  color: '#dc2626',
                  background: 'rgba(220, 38, 38, 0.08)',
                  padding: '8px 10px',
                  borderRadius: 10,
                }}
              >
                {vaultError}
              </div>
            )}

            <div
              style={{
                maxHeight: 340,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {loadingFiles && files.length === 0 && (
                <div className="muted-hint" style={{ textAlign: 'center', padding: 20 }}>
                  Đang tải danh sách tệp từ Google Drive...
                </div>
              )}

              {!loadingFiles && files.length === 0 && (
                <div className="muted-hint" style={{ textAlign: 'center', padding: 20 }}>
                  Chưa có tệp nào trong kho Drive.
                </div>
              )}

              {files.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 12,
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.name}
                    </div>
                    <div className="muted-hint" style={{ fontSize: 11.5 }}>
                      {formatBytes(item.sizeBytes)}
                      {item.modifiedTime
                        ? ` · ${new Date(item.modifiedTime).toLocaleDateString('vi-VN')}`
                        : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <a
                      href={item.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="icon-btn"
                      title="Mở tệp trên Google Drive"
                    >
                      <ExternalLink size={14} />
                    </a>
                    <button
                      type="button"
                      className="icon-btn delete-btn"
                      onClick={() => void handleDeleteFile(item)}
                      title="Xóa tệp khỏi Drive"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
