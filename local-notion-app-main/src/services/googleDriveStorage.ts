// src/services/googleDriveStorage.ts
import { db } from '../db';
import {
  clearStoredGoogleToken,
  ensureGoogleToken,
} from './googleAuth';

const ROOT_FOLDER_NAME = 'LocalNotion_Storage';
const ATTACHMENTS_FOLDER_NAME = 'Attachments';
const WHITEBOARDS_FOLDER_NAME = 'Whiteboards';
const BACKUP_FILE_NAME = 'local-notion-backup.json';
const LAST_BACKUP_KEY = 'local_notion_last_drive_backup';

export interface DriveBackupInfo {
  fileId: string;
  name: string;
  sizeBytes: number;
  modifiedTime: string;
}

export interface DriveAttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  webViewLink: string;
}

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: number;
  app: 'local-notion-app';
  tables: Record<string, any[]>;
}

export interface RestoreResult {
  tablesProcessed: number;
  recordsApplied: number;
  exportedAt: number;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401 || res.status === 403) {
    clearStoredGoogleToken();
    throw new Error(
      'Phiên Google Drive đã hết hạn hoặc thiếu quyền ghi. Hãy bấm thử lại để cấp quyền.'
    );
  }

  return res;
}

async function findOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const conditions = [
    `name='${folderName.replace(/'/g, "\\'")}'`,
    "mimeType='application/vnd.google-apps.folder'",
    'trashed=false',
  ];
  if (parentId) {
    conditions.push(`'${parentId}' in parents`);
  }

  const searchParams = new URLSearchParams({
    q: conditions.join(' and '),
    fields: 'files(id,name)',
    pageSize: '5',
  });

  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${searchParams.toString()}`,
    accessToken
  );

  if (!searchRes.ok) {
    throw new Error(`Không tìm được thư mục Drive (${searchRes.status})`);
  }

  const searchData = await searchRes.json();
  if (Array.isArray(searchData.files) && searchData.files.length > 0) {
    return searchData.files[0].id as string;
  }

  const createRes = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }
  );

  if (!createRes.ok) {
    throw new Error(`Không thể tạo thư mục ${folderName} (${createRes.status})`);
  }

  const created = await createRes.json();
  return created.id as string;
}

async function findBackupFile(
  accessToken: string,
  folderId: string
): Promise<DriveBackupInfo | null> {
  const params = new URLSearchParams({
    q: `name='${BACKUP_FILE_NAME}' and '${folderId}' in parents and trashed=false`,
    fields: 'files(id,name,size,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '1',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  if (!res.ok) {
    throw new Error(`Không thể kiểm tra file sao lưu (${res.status})`);
  }

  const data = await res.json();
  const file = data.files?.[0];
  if (!file) return null;

  return {
    fileId: file.id,
    name: file.name,
    sizeBytes: Number(file.size || 0),
    modifiedTime: file.modifiedTime || new Date().toISOString(),
  };
}

function buildMultipartBody(
  metadata: Record<string, any>,
  content: Blob | string,
  mimeType: string
): { body: Blob; contentType: string } {
  const boundary = `-------localNotion${Date.now()}${Math.random().toString(16).slice(2)}`;
  const headerPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const footerPart = `\r\n--${boundary}--`;

  return {
    body: new Blob([headerPart, content, footerPart]),
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

export function getLocalLastBackupTime(): number | null {
  const raw = localStorage.getItem(LAST_BACKUP_KEY);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function exportDexieSnapshot(): Promise<BackupPayload> {
  const tables: Record<string, any[]> = {};
  for (const table of db.tables) {
    tables[table.name] = await table.toArray();
  }
  return {
    schemaVersion: db.verno,
    exportedAt: Date.now(),
    app: 'local-notion-app',
    tables,
  };
}

export async function getDriveBackupInfo(): Promise<DriveBackupInfo | null> {
  const token = await ensureGoogleToken();
  const folderId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  return findBackupFile(token, folderId);
}

/**
 * Sao lưu toàn bộ dữ liệu Dexie lên Google Drive (LocalNotion_Storage/local-notion-backup.json).
 * Nếu đã có file sao lưu cũ sẽ cập nhật đè lên đúng file đó để tránh làm rác Drive.
 */
export async function backupDatabaseToDrive(): Promise<DriveBackupInfo> {
  const token = await ensureGoogleToken();
  const folderId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const existing = await findBackupFile(token, folderId);

  const snapshot = await exportDexieSnapshot();
  const jsonString = JSON.stringify(snapshot);

  const isUpdate = Boolean(existing?.fileId);
  const metadata = isUpdate
    ? { name: BACKUP_FILE_NAME, mimeType: 'application/json' }
    : {
        name: BACKUP_FILE_NAME,
        parents: [folderId],
        mimeType: 'application/json',
      };

  const { body, contentType } = buildMultipartBody(
    metadata,
    jsonString,
    'application/json'
  );

  const endpoint = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existing!.fileId
      )}?uploadType=multipart&fields=id,name,size,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime';

  const res = await driveFetch(endpoint, token, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });

  if (!res.ok) {
    throw new Error(`Sao lưu lên Google Drive thất bại (${res.status})`);
  }

  const saved = await res.json();
  const now = Date.now();
  localStorage.setItem(LAST_BACKUP_KEY, String(now));

  return {
    fileId: saved.id,
    name: saved.name || BACKUP_FILE_NAME,
    sizeBytes: Number(saved.size || new Blob([jsonString]).size),
    modifiedTime: saved.modifiedTime || new Date(now).toISOString(),
  };
}

/**
 * Khôi phục dữ liệu từ Google Drive về Dexie.
 * - mode = 'merge' (mặc định): Gộp thông minh — thêm bản ghi còn thiếu và chỉ ghi đè bản ghi có updatedAt mới hơn.
 * - mode = 'overwrite': Xóa dữ liệu cục bộ và thay bằng đúng bản sao lưu trên Drive.
 */
export async function restoreDatabaseFromDrive(
  mode: 'merge' | 'overwrite' = 'merge'
): Promise<RestoreResult> {
  const token = await ensureGoogleToken();
  const folderId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const existing = await findBackupFile(token, folderId);

  if (!existing) {
    throw new Error('Chưa tìm thấy bản sao lưu nào trên Google Drive.');
  }

  const downloadRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      existing.fileId
    )}?alt=media`,
    token
  );

  if (!downloadRes.ok) {
    throw new Error(`Không thể tải bản sao lưu (${downloadRes.status})`);
  }

  const payload = (await downloadRes.json()) as BackupPayload;
  if (!payload || typeof payload.tables !== 'object') {
    throw new Error('File sao lưu trên Drive không đúng định dạng.');
  }

  let tablesProcessed = 0;
  let recordsApplied = 0;

  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      const incoming = payload.tables[table.name];
      if (!Array.isArray(incoming)) continue;

      tablesProcessed += 1;

      if (mode === 'overwrite') {
        await table.clear();
        if (incoming.length > 0) {
          await table.bulkPut(incoming);
          recordsApplied += incoming.length;
        }
        continue;
      }

      // Chế độ merge thông minh theo khóa chính + updatedAt
      const keyPath = table.schema.primKey.keyPath;
      if (typeof keyPath !== 'string') {
        continue;
      }

      const localRows = await table.toArray();
      const localMap = new Map<any, any>();
      for (const row of localRows) {
        if (row && row[keyPath] !== undefined) {
          localMap.set(row[keyPath], row);
        }
      }

      const toPut: any[] = [];
      for (const item of incoming) {
        if (!item || item[keyPath] === undefined) continue;
        const localItem = localMap.get(item[keyPath]);

        if (!localItem) {
          toPut.push(item);
        } else if (
          typeof item.updatedAt === 'number' &&
          typeof localItem.updatedAt === 'number' &&
          item.updatedAt > localItem.updatedAt
        ) {
          toPut.push(item);
        }
      }

      if (toPut.length > 0) {
        await table.bulkPut(toPut);
        recordsApplied += toPut.length;
      }
    }
  });

  return {
    tablesProcessed,
    recordsApplied,
    exportedAt: payload.exportedAt || Date.now(),
  };
}

/**
 * Tải file nặng (PDF, ảnh, slide, tài liệu học...) lên thư mục LocalNotion_Storage/Attachments
 * để không chiếm dung lượng Firebase Firestore (giới hạn 1 GiB / 1 MiB mỗi doc).
 */
export async function uploadAttachmentToDrive(
  file: File
): Promise<DriveAttachmentItem> {
  const token = await ensureGoogleToken();
  const rootId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const attachFolderId = await findOrCreateFolder(
    token,
    ATTACHMENTS_FOLDER_NAME,
    rootId
  );

  const mimeType = file.type || 'application/octet-stream';
  const { body, contentType } = buildMultipartBody(
    {
      name: file.name,
      parents: [attachFolderId],
      mimeType,
    },
    file,
    mimeType
  );

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
    }
  );

  if (!res.ok) {
    throw new Error(`Tải tệp lên Drive thất bại (${res.status})`);
  }

  const data = await res.json();
  return {
    id: data.id,
    name: data.name || file.name,
    mimeType: data.mimeType || mimeType,
    sizeBytes: Number(data.size || file.size),
    modifiedTime: data.modifiedTime || new Date().toISOString(),
    webViewLink:
      data.webViewLink ||
      `https://drive.google.com/file/d/${encodeURIComponent(data.id)}/view`,
  };
}

export async function listDriveAttachments(): Promise<DriveAttachmentItem[]> {
  const token = await ensureGoogleToken();
  const rootId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const attachFolderId = await findOrCreateFolder(
    token,
    ATTACHMENTS_FOLDER_NAME,
    rootId
  );

  const params = new URLSearchParams({
    q: `'${attachFolderId}' in parents and trashed=false`,
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '50',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );

  if (!res.ok) {
    throw new Error(`Không tải được danh sách tệp Drive (${res.status})`);
  }

  const data = await res.json();
  return (data.files ?? []).map((f: any) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType || '',
    sizeBytes: Number(f.size || 0),
    modifiedTime: f.modifiedTime || '',
    webViewLink:
      f.webViewLink ||
      `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`,
  }));
}

export async function deleteDriveAttachment(fileId: string): Promise<void> {
  const token = await ensureGoogleToken();
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
  if (!res.ok && res.status !== 204) {
    throw new Error(`Không xóa được tệp trên Drive (${res.status})`);
  }
}


/**
 * Lưu dữ liệu JSON của Bảng trắng vô cực lên Google Drive (LocalNotion_Storage/Whiteboards/)
 * để không làm nặng Firebase Firestore (giới hạn ~1 MiB/doc).
 */
export async function saveWhiteboardToDrive(
  title: string,
  sceneJson: string,
  existingFileId?: string
): Promise<{ fileId: string; modifiedTime: string }> {
  const token = await ensureGoogleToken();
  const rootId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const wbFolderId = await findOrCreateFolder(
    token,
    WHITEBOARDS_FOLDER_NAME,
    rootId
  );

  const safeFileName = `${title.trim().replace(/[\\/:*?"<>|]/g, '_') || 'Whiteboard'}.whiteboard.json`;
  const isUpdate = Boolean(existingFileId);
  const metadata = isUpdate
    ? { name: safeFileName, mimeType: 'application/json' }
    : {
        name: safeFileName,
        parents: [wbFolderId],
        mimeType: 'application/json',
      };

  const { body, contentType } = buildMultipartBody(
    metadata,
    sceneJson,
    'application/json'
  );

  const endpoint = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existingFileId!
      )}?uploadType=multipart&fields=id,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime';

  const res = await driveFetch(endpoint, token, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });

  if (!res.ok) {
    throw new Error(`Không thể lưu bảng trắng lên Google Drive (${res.status})`);
  }

  const saved = await res.json();
  return {
    fileId: saved.id as string,
    modifiedTime: saved.modifiedTime || new Date().toISOString(),
  };
}

export async function loadWhiteboardFromDrive(fileId: string): Promise<string> {
  const token = await ensureGoogleToken();
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token
  );
  if (!res.ok) {
    throw new Error(`Không thể tải bảng trắng từ Google Drive (${res.status})`);
  }
  return res.text();
}

export async function deleteWhiteboardFromDrive(fileId: string): Promise<void> {
  const token = await ensureGoogleToken();
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    throw new Error(`Không xóa được bảng trắng trên Drive (${res.status})`);
  }
}
