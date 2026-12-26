import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, type FocusSession, type Page } from '../db';
import { firestore } from './firebase.ts';
import { getJsonByteSize, MAX_PAGE_HARD_BYTES } from './tiptapContent';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncStatus {
  state: SyncState;
  message: string;
}

// ID riêng cho từng tab để bỏ qua snapshot do chính tab này vừa đẩy lên
const CLIENT_ID =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `client_${Date.now()}_${Math.random().toString(36).slice(2)}`;

const DEBOUNCE_MS = 1500;
const FOCUS_SHARD_PREFIX = 'focus_';
const PAGE_SHARD_PREFIX = 'page_';

function sanitizeForFirestore<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

function getPageShardKey(pageId: number): string {
  return `${PAGE_SHARD_PREFIX}${pageId}`;
}

function parsePageIdFromShardKey(shardKey: string): number | null {
  const match = shardKey.match(/^page_(\d+)$/);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function getMonthShardKey(timestamp: number): string {
  const d = new Date(timestamp || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${FOCUS_SHARD_PREFIX}${y}_${m}`;
}

function getMonthRangeFromShardKey(
  shardKey: string
): { start: number; end: number } | null {
  const match = shardKey.match(/^focus_(\d{4})_(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0).getTime();
  const end = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0).getTime();
  return { start, end };
}

export function startFirestoreSync(
  uid: string,
  onStatus: (status: SyncStatus) => void
): () => void {
  if (!firestore) {
    onStatus({ state: 'error', message: 'Chưa cấu hình Firebase' });
    return () => {};
  }

  const fs = firestore;
  const tablesColRef = collection(fs, 'users', uid, 'tables');

  const applyingRemote = new Set<string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const hookCleanups: Array<() => void> = [];
  const knownFocusShards = new Set<string>();
  const knownPageShards = new Set<string>();
  const lastPushedPageUpdatedAt = new Map<number, number>();
  let hasMigratedAllPagesToShards = false;
  let unsubscribeSnapshot: Unsubscribe | null = null;
  let stopped = false;

  const markSynced = () => {
    if (stopped) return;
    const time = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    onStatus({ state: 'synced', message: `Đã đồng bộ lúc ${time}` });
  };

  // Tách bảng focusSessions theo từng tháng (focus_YYYY_MM) để không bao giờ chạm trần ~1 MiB/doc của Firestore
  const pushFocusSessionsSharded = async () => {
    if (stopped) return;
    try {
      onStatus({ state: 'syncing', message: 'Đang đồng bộ phiên tập trung...' });
      const rows = await db.focusSessions.toArray();
      const grouped = new Map<string, FocusSession[]>();

      for (const row of rows) {
        const key = getMonthShardKey(row.startedAt);
        const list = grouped.get(key) || [];
        list.push(row);
        grouped.set(key, list);
        knownFocusShards.add(key);
      }

      // Đảm bảo các tháng trước đó đã từng đồng bộ cũng được cập nhật nếu user xóa hết phiên trong tháng đó
      for (const key of knownFocusShards) {
        if (!grouped.has(key)) {
          grouped.set(key, []);
        }
      }

      for (const [shardKey, monthRows] of grouped.entries()) {
        if (stopped) return;
        const docRef = doc(fs, 'users', uid, 'tables', shardKey);
        await setDoc(docRef, {
          rows: sanitizeForFirestore(monthRows),
          updatedAt: Date.now(),
          clientId: CLIENT_ID,
          sharded: true,
        });
      }
      markSynced();
    } catch (err: any) {
      if (!stopped) {
        onStatus({
          state: navigator.onLine ? 'error' : 'offline',
          message: navigator.onLine
            ? `Lỗi đồng bộ Focus: ${err?.message || 'Không xác định'}`
            : 'Đang ngoại tuyến (lưu cục bộ)',
        });
      }
    }
  };

  // Tách bảng pages theo từng trang (page_<id>) để mỗi trang có trọn trần 1 MiB/doc của Firestore
  const pushPagesSharded = async (forceAll = false) => {
    if (stopped) return;
    try {
      onStatus({ state: 'syncing', message: 'Đang đồng bộ tài liệu...' });
      const rows = await db.pages.toArray();
      const currentShardKeys = new Set<string>();
      const pushEverything = forceAll || !hasMigratedAllPagesToShards;
      let oversizedTitle: string | null = null;

      for (const row of rows) {
        if (stopped) return;
        if (typeof row.id !== 'number') continue;
        const shardKey = getPageShardKey(row.id);
        currentShardKeys.add(shardKey);

        const prevUpdatedAt = lastPushedPageUpdatedAt.get(row.id);
        const needsPush =
          pushEverything ||
          !knownPageShards.has(shardKey) ||
          prevUpdatedAt !== row.updatedAt;

        if (!needsPush) continue;

        const cleanRow = sanitizeForFirestore<Page>(row);
        const bytes = getJsonByteSize(cleanRow);
        if (bytes > MAX_PAGE_HARD_BYTES) {
          oversizedTitle = cleanRow.title || `Trang #${row.id}`;
          continue;
        }

        const docRef = doc(fs, 'users', uid, 'tables', shardKey);
        await setDoc(docRef, {
          rows: [cleanRow],
          deleted: false,
          updatedAt: Date.now(),
          clientId: CLIENT_ID,
          sharded: true,
        });
        knownPageShards.add(shardKey);
        lastPushedPageUpdatedAt.set(row.id, row.updatedAt);
      }

      // Đánh dấu xóa cho các shard từng tồn tại nhưng trang đã bị xóa ở local
      for (const shardKey of Array.from(knownPageShards)) {
        if (stopped) return;
        if (!currentShardKeys.has(shardKey)) {
          const docRef = doc(fs, 'users', uid, 'tables', shardKey);
          await setDoc(docRef, {
            rows: [],
            deleted: true,
            updatedAt: Date.now(),
            clientId: CLIENT_ID,
            sharded: true,
          });
          const deletedId = parsePageIdFromShardKey(shardKey);
          if (deletedId !== null) {
            lastPushedPageUpdatedAt.delete(deletedId);
          }
          knownPageShards.delete(shardKey);
        }
      }

      hasMigratedAllPagesToShards = true;

      if (oversizedTitle) {
        onStatus({
          state: 'error',
          message: `Trang "${oversizedTitle}" vượt giới hạn 1 MiB của Firestore (hãy rút gọn hoặc bỏ dữ liệu lớn).`,
        });
      } else {
        markSynced();
      }
    } catch (err: any) {
      if (!stopped) {
        onStatus({
          state: navigator.onLine ? 'error' : 'offline',
          message: navigator.onLine
            ? `Lỗi đồng bộ Tài liệu: ${err?.message || 'Không xác định'}`
            : 'Đang ngoại tuyến (lưu cục bộ)',
        });
      }
    }
  };

  const pushTable = async (tableName: string) => {
    if (stopped) return;
    if (tableName === 'focusSessions') {
      await pushFocusSessionsSharded();
      return;
    }
    if (tableName === 'pages') {
      await pushPagesSharded();
      return;
    }

    const table = db.tables.find((t) => t.name === tableName);
    if (!table) return;

    try {
      onStatus({ state: 'syncing', message: 'Đang đồng bộ lên Cloud...' });
      const rows = await table.toArray();
      const docRef = doc(fs, 'users', uid, 'tables', tableName);
      await setDoc(docRef, {
        rows: sanitizeForFirestore(rows),
        updatedAt: Date.now(),
        clientId: CLIENT_ID,
      });
      markSynced();
    } catch (err: any) {
      if (!stopped) {
        onStatus({
          state: navigator.onLine ? 'error' : 'offline',
          message: navigator.onLine
            ? `Lỗi đồng bộ: ${err?.message || 'Không xác định'}`
            : 'Đang ngoại tuyến (lưu cục bộ)',
        });
      }
    }
  };

  const schedulePush = (tableName: string) => {
    if (stopped || applyingRemote.has(tableName)) return;
    const prev = timers.get(tableName);
    if (prev) clearTimeout(prev);
    const nextTimer = setTimeout(() => {
      timers.delete(tableName);
      void pushTable(tableName);
    }, DEBOUNCE_MS);
    timers.set(tableName, nextTimer);
  };

  // 1. Gắn hook lên tất cả bảng Dexie để tự động đẩy khi có thay đổi
  for (const table of db.tables) {
    const name = table.name;
    const onCreating = () => schedulePush(name);
    const onUpdating = () => schedulePush(name);
    const onDeleting = () => schedulePush(name);

    table.hook('creating', onCreating);
    table.hook('updating', onUpdating);
    table.hook('deleting', onDeleting);

    hookCleanups.push(() => {
      table.hook('creating').unsubscribe(onCreating);
      table.hook('updating').unsubscribe(onUpdating);
      table.hook('deleting').unsubscribe(onDeleting);
    });
  }

  // 2. Đồng bộ lần đầu & bật lắng nghe Realtime
  const bootstrapAndListen = async () => {
    try {
      onStatus({ state: 'syncing', message: 'Đang kết nối Firestore...' });
      const initialSnap = await getDocs(tablesColRef);
      const remoteNames = new Set(initialSnap.docs.map((d) => d.id));

      for (const name of remoteNames) {
        if (name.startsWith(FOCUS_SHARD_PREFIX)) {
          knownFocusShards.add(name);
        } else if (name.startsWith(PAGE_SHARD_PREFIX)) {
          knownPageShards.add(name);
        }
      }
      if (knownPageShards.size > 0) {
        hasMigratedAllPagesToShards = true;
      }

      for (const table of db.tables) {
        if (table.name === 'focusSessions') {
          const localRows = await db.focusSessions.toArray();
          const hasAnyRemoteFocus =
            knownFocusShards.size > 0 || remoteNames.has('focusSessions');
          if (!hasAnyRemoteFocus && localRows.length > 0) {
            await pushFocusSessionsSharded();
          }
          continue;
        }
        if (table.name === 'pages') {
          const localPages = await db.pages.toArray();
          const hasAnyRemotePages =
            knownPageShards.size > 0 || remoteNames.has('pages');
          if (!hasAnyRemotePages && localPages.length > 0) {
            await pushPagesSharded(true);
          } else {
            for (const p of localPages) {
              if (typeof p.id === 'number') {
                lastPushedPageUpdatedAt.set(p.id, p.updatedAt);
              }
            }
          }
          continue;
        }
        if (!remoteNames.has(table.name)) {
          const localRows = await table.toArray();
          if (localRows.length > 0) {
            await pushTable(table.name);
          }
        }
      }

      if (stopped) return;

      unsubscribeSnapshot = onSnapshot(
        tablesColRef,
        async (snapshot) => {
          if (stopped) return;
          const changedDocs = snapshot.docChanges();
          if (changedDocs.length === 0) {
            onStatus({ state: 'synced', message: 'Đã đồng bộ Realtime' });
            return;
          }

          for (const change of changedDocs) {
            if (change.type === 'removed') continue;
            const docId = change.doc.id;
            const data = change.doc.data();

            if (data?.clientId === CLIENT_ID) continue;
            if (!Array.isArray(data?.rows)) continue;

            // Nhận shard theo tháng cho focusSessions (focus_YYYY_MM)
            if (docId.startsWith(FOCUS_SHARD_PREFIX)) {
              const range = getMonthRangeFromShardKey(docId);
              if (!range) continue;
              knownFocusShards.add(docId);

              applyingRemote.add('focusSessions');
              try {
                await db.transaction('rw', db.focusSessions, async () => {
                  const existingInMonth = await db.focusSessions
                    .where('startedAt')
                    .between(range.start, range.end, true, false)
                    .primaryKeys();
                  if (existingInMonth.length > 0) {
                    await db.focusSessions.bulkDelete(existingInMonth);
                  }
                  if (data.rows.length > 0) {
                    await db.focusSessions.bulkPut(data.rows);
                  }
                });
              } finally {
                applyingRemote.delete('focusSessions');
              }
              continue;
            }

            // Tương thích ngược nếu còn document focusSessions cũ (chưa sharded)
            if (docId === 'focusSessions' && knownFocusShards.size > 0) {
              continue;
            }

            // Nhận shard theo từng trang cho pages (page_<id>)
            if (docId.startsWith(PAGE_SHARD_PREFIX)) {
              const pageId = parsePageIdFromShardKey(docId);
              if (pageId === null) continue;
              hasMigratedAllPagesToShards = true;

              applyingRemote.add('pages');
              try {
                if (data.deleted === true || data.rows.length === 0) {
                  knownPageShards.delete(docId);
                  lastPushedPageUpdatedAt.delete(pageId);
                  await db.pages.delete(pageId);
                } else {
                  const incomingPage = data.rows[0] as Page;
                  knownPageShards.add(docId);
                  lastPushedPageUpdatedAt.set(pageId, incomingPage.updatedAt);
                  await db.pages.put(incomingPage);
                }
              } finally {
                applyingRemote.delete('pages');
              }
              continue;
            }

            // Tương thích ngược nếu còn document pages cũ (chưa sharded)
            if (docId === 'pages' && knownPageShards.size > 0) {
              continue;
            }

            const table = db.tables.find((t) => t.name === docId);
            if (!table) continue;

            applyingRemote.add(docId);
            try {
              await db.transaction('rw', table, async () => {
                await table.clear();
                if (data.rows.length > 0) {
                  await table.bulkPut(data.rows);
                }
              });
            } finally {
              applyingRemote.delete(docId);
            }
          }

          markSynced();
        },
        (err) => {
          if (!stopped) {
            onStatus({
              state: 'error',
              message: `Lỗi kết nối Cloud: ${err.message}`,
            });
          }
        }
      );
    } catch (err: any) {
      if (!stopped) {
        onStatus({
          state: navigator.onLine ? 'error' : 'offline',
          message: navigator.onLine
            ? `Không thể kết nối: ${err?.message || 'Lỗi Firestore'}`
            : 'Đang ngoại tuyến (lưu cục bộ)',
        });
      }
    }
  };

  void bootstrapAndListen();

  return () => {
    stopped = true;
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    hookCleanups.forEach((fn) => fn());
    if (unsubscribeSnapshot) unsubscribeSnapshot();
  };
}
