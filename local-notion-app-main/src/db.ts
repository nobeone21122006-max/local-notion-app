import Dexie, { type EntityTable } from 'dexie';

export type EntityType = 'doc' | 'course' | 'project' | 'book' | 'note';

export const ENTITY_TYPE_META: Record<
  EntityType,
  { label: string; icon: string; color: string }
> = {
  doc: { label: 'Tài liệu', icon: '📄', color: '#2563eb' },
  course: { label: 'Môn học', icon: '🎓', color: '#7c3aed' },
  project: { label: 'Dự án', icon: '🚀', color: '#e46548' },
  book: { label: 'Sách / Khóa học', icon: '📚', color: '#059669' },
  note: { label: 'Ghi chú / Ý tưởng', icon: '💡', color: '#d97706' },
};

export interface TiptapDocJson {
  type: 'doc';
  content?: Array<Record<string, any>>;
}

export interface Page {
  id?: number;
  title: string;
  content: any[];
  // Nội dung Tiptap 3 ProseMirror JSON (không index trong Dexie để nhẹ bộ nhớ)
  docJson?: TiptapDocJson;
  contentVersion?: 'tiptap-v1';
  wordCount?: number;
  parentId: number | null;
  isPinned: boolean;
  tags: string[];
  updatedAt: number;
  googleDocId?: string;
  googleDocUrl?: string;
  googleDocTitle?: string;
  googleDocSyncedAt?: number;
  // Giai đoạn 4: PKM Object Types + Life Area + Summary hỗ trợ [[backlinks]]
  entityType?: EntityType;
  areaId?: number | null;
  summary?: string;
  // Dự phòng khóa riêng tư E2EE cho từng trang (Đợt 2)
  isLocked?: boolean;
  encryptedIv?: string;
  encryptedBody?: string;
}

export interface WhiteboardMeta {
  id?: number;
  title: string;
  areaId?: number | null;
  driveFileId?: string;
  elementCount?: number;
  updatedAt: number;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface CalendarEvent {
  id?: number;
  date: string;
  title: string;
  tags: string[];
  note?: string;
  todos?: TodoItem[];
}

export type MoodType = 'focused' | 'great' | 'neutral' | 'tired';

export interface JournalInboxItem {
  id: string;
  text: string;
  done?: boolean;
  promotedToTask?: boolean;
}

export interface JournalEntry {
  id?: number;
  date: string;
  mood: MoodType;
  sleepHours: number;
  highlights: string;
  content: string;
  updatedAt: number;
  // Giai đoạn 3: Năng lượng, Căng thẳng, Hộp thư Inbox & Khóa riêng tư E2EE
  energy?: number; // 1 -> 5
  stress?: number; // 1 -> 5
  inboxItems?: JournalInboxItem[];
  isLocked?: boolean;
  encryptedIv?: string;
  encryptedBody?: string;
}

export type HabitType = 'build' | 'quit';

export interface Habit {
  id?: number;
  name: string;
  category: string;
  completedDates: string[];
  createdAt: number;
  // Giai đoạn 2: mở rộng Build/Quit & nối trục Life Areas / Goals
  type?: HabitType;
  quitStartDate?: string; // YYYY-MM-DD (dành cho thói quen xấu cần bỏ)
  areaId?: number | null;
  goalId?: number | null;
}

export interface GoalMilestone {
  id: string;
  text: string;
  done: boolean;
}

export interface Goal {
  id?: number;
  title: string;
  category: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  milestones: GoalMilestone[];
  updatedAt: number;
  // Giai đoạn 2
  areaId?: number | null;
  deadline?: string; // YYYY-MM-DD
}

export interface QuickNote {
  id?: number;
  text: string;
  createdAt: number;
}

// --- HỒ SƠ CÁ NHÂN: MÔN HỌC, THÀNH TÍCH, KÉT SẮT ---
export interface Course {
  id?: number;
  semester: string;
  name: string;
  credits: number;
  score10: number | null;
  status: 'studying' | 'completed';
  regularScore?: number;
  regularWeight?: number;
  projectScore?: number;
  projectWeight?: number;
  midtermScore?: number;
  midtermWeight?: number;
  targetGpa?: number;
}

export type AchievementType = 'award' | 'activity' | 'project';

export interface Achievement {
  id?: number;
  type: AchievementType;
  title: string;
  time: string;
  organization: string;
  description: string;
  link?: string;
  createdAt: number;
}

export interface VaultConfig {
  id: string; // 'main'
  salt: string;
  checkIv: string;
  checkCiphertext: string;
}

export interface EncryptedVaultItem {
  id?: number;
  iv: string;
  ciphertext: string;
  updatedAt: number;
}

// --- GIAI ĐOẠN 1: COUNTDOWN & FOCUS SESSIONS ---
export interface CountdownItem {
  id?: number;
  title: string;
  targetDate: string; // YYYY-MM-DD
  category?: string;
  color?: 'coral' | 'blue' | 'purple' | 'mint' | 'amber';
  updatedAt: number;
}

export type FocusMode = 'pomodoro' | 'animedoro' | 'deep' | 'stopwatch';

export interface FocusSession {
  id?: number;
  taskTitle: string;
  mode: FocusMode;
  startedAt: number;
  durationSec: number;
  completed: boolean;
  // Giai đoạn 2: gắn nguồn việc / mảng / mục tiêu
  taskId?: number | null;
  areaId?: number | null;
  goalId?: number | null;
}

// --- GIAI ĐOẠN 2: LIFE AREAS & TASKS (EISENHOWER + MUST/SHOULD/WANT + TIME BLOCKING) ---
export interface LifeArea {
  id?: number;
  name: string;
  color: string;
  icon: string;
  createdAt: number;
}

export type TaskPriority = 'must' | 'should' | 'want';
export type EisenhowerQuad = 'q1' | 'q2' | 'q3' | 'q4';
export type TaskStatus = 'todo' | 'doing' | 'done';

export interface TaskItem {
  id?: number;
  title: string;
  date?: string; // YYYY-MM-DD (bỏ trống = chưa lên lịch / backlog)
  startTime?: string; // HH:mm (dùng cho Time Blocking, vd: "09:00")
  durationMin?: number; // Thời lượng dự kiến tính bằng phút (mặc định 30)
  priority: TaskPriority;
  eisenhower: EisenhowerQuad;
  status: TaskStatus;
  areaId?: number | null;
  goalId?: number | null;
  estimatedPomos?: number;
  completedPomos?: number;
  note?: string;
  // Giai đoạn 3: Liên kết GitHub Issues
  githubIssueId?: string; // vd: owner/repo#12
  githubUrl?: string;
  updatedAt: number;
}

// --- GIAI ĐOẠN 3: PERSONAL CRM (QUAN HỆ & NHẮC GIỮ LIÊN LẠC) ---
export interface PersonContact {
  id?: number;
  name: string;
  relation: string; // Gia đình, Bạn đại học, CLB, Mentor, Công việc, Khác
  birthday?: string; // YYYY-MM-DD
  contactInfo?: string; // SĐT, Zalo, Email, Facebook...
  lastContactAt?: string; // YYYY-MM-DD
  remindEveryDays?: number; // 0 = không nhắc
  talkingPoints?: string; // Chuyện muốn hỏi lần gặp tới
  privateNotes?: string; // Ghi chú riêng (xóa trắng khi bật khóa E2EE)
  isNoteLocked?: boolean;
  encryptedIv?: string;
  encryptedNotes?: string;
  updatedAt: number;
}


// --- HỒ SƠ DANH TÍNH & BỘ QUY TẮC CÁ NHÂN ---
export interface ProfileLink {
  id: string;
  label: string;
  url: string;
}

export interface PersonalRule {
  id: string;
  category: string; // 'life' | 'study' | 'health' | 'anti' | tên nhóm tự tạo
  text: string;
  reason?: string;
  pinned?: boolean;
  createdAt: number;
}

export interface UserProfile {
  id: string; // 'main'
  fullName: string;
  nickname: string;
  avatarEmoji: string;
  avatarUrl?: string;
  motto: string;
  bio: string;
  school: string;
  major: string;
  className: string;
  studentId: string;
  birthday: string;
  hometown: string;
  location: string;
  links: ProfileLink[];
  nowItems: string[];
  hobbies: string[];
  rechargeWays: string[];
  skills: string[];
  rules: PersonalRule[];
  customRuleCategories: string[];
  updatedAt: number;
}

// --- MỤC TÀI CHÍNH CÁ NHÂN (OFFLINE-FIRST, INTEGER VND, SOFT-DELETE) ---
export type FinanceTxType = 'expense' | 'income' | 'transfer';
export type FinanceBucket = 'fixed' | 'sinking' | 'flex' | 'income' | 'transfer';
export type FinanceWalletKind = 'cash' | 'bank' | 'ewallet';

export interface FinanceWallet {
  id: string;
  name: string;
  icon: string;
  kind: FinanceWalletKind;
  initialBalance: number; // integer VND
}

export interface FinanceTransaction {
  id: string; // UUID ổn định tránh xung đột offline giữa nhiều thiết bị
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  type: FinanceTxType;
  amount: number; // integer VND >= 0
  bucket: FinanceBucket;
  categoryId: string;
  walletId: string;
  toWalletId?: string; // Dùng cho chuyển ví (type === 'transfer')
  note: string;
  tags: string[];
  recurringId?: string;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface FinanceCategory {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: 'expense' | 'income';
  defaultBucket: 'fixed' | 'sinking' | 'flex' | 'income';
  keywords?: string[];
  isSystem?: boolean;
  sortOrder: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface FinanceBudget {
  id: string; // 'YYYY-MM' cho ngân sách tháng hoặc '_config' cho danh sách ví & mặc định
  monthKey: string;
  cycleStartDay: number; // 1..28
  incomeTarget: number; // integer VND >= 0
  fixedLimit: number; // integer VND >= 0
  sinkingLimit: number; // integer VND >= 0
  flexLimit: number; // integer VND >= 0
  categoryLimits?: Record<string, number>;
  wallets?: FinanceWallet[];
  updatedAt: number;
  deletedAt?: number | null;
}

export interface FinanceRecurring {
  id: string;
  title: string;
  amount: number; // integer VND >= 0
  type: 'expense' | 'income';
  bucket: 'fixed' | 'sinking' | 'flex' | 'income';
  categoryId: string;
  walletId: string;
  dayOfMonth: number; // 1..31
  frequency: 'monthly' | 'weekly';
  nextDueDate: string; // YYYY-MM-DD
  lastPaidDate?: string; // YYYY-MM-DD
  lastPaidMonthKey?: string; // YYYY-MM (chặn tạo trùng trong cùng kỳ)
  active: boolean;
  updatedAt: number;
  deletedAt?: number | null;
}

export type FinanceDebtType = 'payable' | 'receivable';
export type FinanceDebtStatus = 'open' | 'settled';

export interface FinanceDebt {
  id: string;
  type: FinanceDebtType; // 'payable' = Mình đang nợ, 'receivable' = Người khác đang nợ
  person: string;
  amount: number; // integer VND >= 0
  paidAmount: number; // integer VND, luôn đảm bảo 0 <= paidAmount <= amount
  walletId?: string; // tuỳ chọn: nếu có thì tự cập nhật số dư ví
  dueDate?: string; // YYYY-MM-DD
  status: FinanceDebtStatus;
  note?: string;
  updatedAt: number;
  deletedAt?: number | null;
}

export const DEFAULT_RULE_CATEGORIES = [
  { id: 'life', label: 'Quy tắc sống', icon: '🧭', color: '#2563eb' },
  { id: 'study', label: 'Quy tắc học & Deep Work', icon: '📚', color: '#7c3aed' },
  { id: 'health', label: 'Sức khỏe & Năng lượng', icon: '💪', color: '#059669' },
  { id: 'anti', label: 'Danh sách "Nói KHÔNG"', icon: '🚫', color: '#dc2626' },
] as const;

export const MOOD_META: Record<MoodType, { emoji: string; label: string }> = {
  focused: { emoji: '🔥', label: 'Tập trung' },
  great: { emoji: '😄', label: 'Tốt' },
  neutral: { emoji: '😐', label: 'Bình thường' },
  tired: { emoji: '😴', label: 'Mệt mỏi' },
};

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; short: string; color: string; bg: string }
> = {
  must: {
    label: 'Phải làm (Must)',
    short: 'MUST',
    color: '#c2410c',
    bg: 'rgba(228, 101, 72, 0.16)',
  },
  should: {
    label: 'Nên làm (Should)',
    short: 'SHOULD',
    color: '#1d4ed8',
    bg: 'rgba(59, 130, 246, 0.14)',
  },
  want: {
    label: 'Muốn làm (Want)',
    short: 'WANT',
    color: '#047857',
    bg: 'rgba(16, 185, 129, 0.14)',
  },
};

export const EISENHOWER_META: Record<
  EisenhowerQuad,
  { title: string; subtitle: string; badge: string; accent: string }
> = {
  q1: {
    title: 'Khẩn cấp & Quan trọng',
    subtitle: 'Làm ngay hôm nay',
    badge: 'Q1 · Làm ngay',
    accent: '#dc2626',
  },
  q2: {
    title: 'Quan trọng, không khẩn cấp',
    subtitle: 'Lên lịch tập trung sâu',
    badge: 'Q2 · Lên lịch',
    accent: '#2563eb',
  },
  q3: {
    title: 'Khẩn cấp, ít quan trọng',
    subtitle: 'Xử lý nhanh / tối giản',
    badge: 'Q3 · Xử lý nhanh',
    accent: '#d97706',
  },
  q4: {
    title: 'Không khẩn cấp, ít quan trọng',
    subtitle: 'Cân nhắc để sau hoặc bỏ',
    badge: 'Q4 · Để sau',
    accent: '#64748b',
  },
};

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateToKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const db = new Dexie('LocalNotionDB') as Dexie & {
  pages: EntityTable<Page, 'id'>;
  events: EntityTable<CalendarEvent, 'id'>;
  journals: EntityTable<JournalEntry, 'id'>;
  habits: EntityTable<Habit, 'id'>;
  goals: EntityTable<Goal, 'id'>;
  quickNotes: EntityTable<QuickNote, 'id'>;
  courses: EntityTable<Course, 'id'>;
  achievements: EntityTable<Achievement, 'id'>;
  vaultConfig: EntityTable<VaultConfig, 'id'>;
  vaultItems: EntityTable<EncryptedVaultItem, 'id'>;
  countdowns: EntityTable<CountdownItem, 'id'>;
  focusSessions: EntityTable<FocusSession, 'id'>;
  lifeAreas: EntityTable<LifeArea, 'id'>;
  tasks: EntityTable<TaskItem, 'id'>;
  people: EntityTable<PersonContact, 'id'>;
  whiteboards: EntityTable<WhiteboardMeta, 'id'>;
  userProfile: EntityTable<UserProfile, 'id'>;
  financeTransactions: EntityTable<FinanceTransaction, 'id'>;
  financeCategories: EntityTable<FinanceCategory, 'id'>;
  financeBudgets: EntityTable<FinanceBudget, 'id'>;
  financeRecurring: EntityTable<FinanceRecurring, 'id'>;
  financeDebts: EntityTable<FinanceDebt, 'id'>;
};

db.version(1).stores({
  pages: '++id, title, updatedAt',
});

db.version(2)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, updatedAt',
  })
  .upgrade((tx) => {
    return tx
      .table('pages')
      .toCollection()
      .modify((page) => {
        if (page.parentId === undefined) page.parentId = null;
        if (page.isPinned === undefined) page.isPinned = false;
        if (!Array.isArray(page.tags)) page.tags = [];
      });
  });

db.version(3).stores({
  pages: '++id, title, parentId, isPinned, *tags, updatedAt',
  events: '++id, date, title',
});

db.version(4)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, updatedAt',
    events: '++id, date, title, *tags',
  })
  .upgrade((tx) => {
    return tx
      .table('events')
      .toCollection()
      .modify((ev) => {
        if (!Array.isArray(ev.tags)) ev.tags = [];
        if (ev.note === undefined) ev.note = '';
      });
  });

db.version(5)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, updatedAt',
    events: '++id, date, title, *tags',
  })
  .upgrade((tx) => {
    return tx
      .table('events')
      .toCollection()
      .modify((ev) => {
        if (!Array.isArray(ev.todos)) ev.todos = [];
      });
  });

db.version(6).stores({
  pages: '++id, title, parentId, isPinned, *tags, updatedAt',
  events: '++id, date, title, *tags',
  journals: '++id, &date, mood, updatedAt',
  habits: '++id, name, category',
  goals: '++id, title, category, updatedAt',
  quickNotes: '++id, createdAt',
});

db.version(7).stores({
  pages: '++id, title, parentId, isPinned, *tags, updatedAt',
  events: '++id, date, title, *tags',
  journals: '++id, &date, mood, updatedAt',
  habits: '++id, name, category',
  goals: '++id, title, category, updatedAt',
  quickNotes: '++id, createdAt',
  courses: '++id, semester, name, status',
  achievements: '++id, type, title, createdAt',
  vaultConfig: 'id',
  vaultItems: '++id, updatedAt',
});

db.version(8)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, updatedAt',
    events: '++id, date, title, *tags',
    journals: '++id, &date, mood, updatedAt',
    habits: '++id, name, category',
    goals: '++id, title, category, updatedAt',
    quickNotes: '++id, createdAt',
    courses: '++id, semester, name, status',
    achievements: '++id, type, title, createdAt',
    vaultConfig: 'id',
    vaultItems: '++id, updatedAt',
    countdowns: '++id, targetDate, updatedAt',
    focusSessions: '++id, startedAt, mode, completed',
  })
  .upgrade(async (tx) => {
    const validMoods = new Set(['focused', 'great', 'neutral', 'tired']);
    await tx
      .table('journals')
      .toCollection()
      .modify((j) => {
        if (!validMoods.has(j.mood)) j.mood = 'neutral';
      });
    await tx
      .table('habits')
      .toCollection()
      .modify((h) => {
        if (!Array.isArray(h.completedDates)) h.completedDates = [];
      });
  });

db.version(9)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, updatedAt',
    events: '++id, date, title, *tags',
    journals: '++id, &date, mood, updatedAt',
    habits: '++id, name, category, type, areaId, goalId',
    goals: '++id, title, category, areaId, updatedAt',
    quickNotes: '++id, createdAt',
    courses: '++id, semester, name, status',
    achievements: '++id, type, title, createdAt',
    vaultConfig: 'id',
    vaultItems: '++id, updatedAt',
    countdowns: '++id, targetDate, updatedAt',
    focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
    lifeAreas: '++id, name, createdAt',
    tasks: '++id, date, status, priority, eisenhower, areaId, goalId, updatedAt',
  })
  .upgrade(async (tx) => {
    await tx
      .table('habits')
      .toCollection()
      .modify((h) => {
        if (!h.type) h.type = 'build';
        if (!Array.isArray(h.completedDates)) h.completedDates = [];
      });
  });

db.version(10)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, updatedAt',
    events: '++id, date, title, *tags',
    journals: '++id, &date, mood, updatedAt',
    habits: '++id, name, category, type, areaId, goalId',
    goals: '++id, title, category, areaId, updatedAt',
    quickNotes: '++id, createdAt',
    courses: '++id, semester, name, status',
    achievements: '++id, type, title, createdAt',
    vaultConfig: 'id',
    vaultItems: '++id, updatedAt',
    countdowns: '++id, targetDate, updatedAt',
    focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
    lifeAreas: '++id, name, createdAt',
    tasks: '++id, date, status, priority, eisenhower, areaId, goalId, githubIssueId, updatedAt',
    people: '++id, name, relation, birthday, lastContactAt, updatedAt',
  })
  .upgrade(async (tx) => {
    const validMoods = new Set(['focused', 'great', 'neutral', 'tired']);
    await tx
      .table('journals')
      .toCollection()
      .modify((j) => {
        if (!validMoods.has(j.mood)) j.mood = 'great';
        if (!Array.isArray(j.inboxItems)) j.inboxItems = [];
      });
  });

db.version(11)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, entityType, areaId, updatedAt',
    events: '++id, date, title, *tags',
    journals: '++id, &date, mood, updatedAt',
    habits: '++id, name, category, type, areaId, goalId',
    goals: '++id, title, category, areaId, updatedAt',
    quickNotes: '++id, createdAt',
    courses: '++id, semester, name, status',
    achievements: '++id, type, title, createdAt',
    vaultConfig: 'id',
    vaultItems: '++id, updatedAt',
    countdowns: '++id, targetDate, updatedAt',
    focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
    lifeAreas: '++id, name, createdAt',
    tasks: '++id, date, status, priority, eisenhower, areaId, goalId, githubIssueId, updatedAt',
    people: '++id, name, relation, birthday, lastContactAt, updatedAt',
    whiteboards: '++id, title, areaId, updatedAt',
  })
  .upgrade(async (tx) => {
    await tx
      .table('pages')
      .toCollection()
      .modify((p) => {
        if (!p.entityType) p.entityType = 'doc';
      });
  });

db.version(12).stores({
  pages: '++id, title, parentId, isPinned, *tags, entityType, areaId, updatedAt',
  events: '++id, date, title, *tags',
  journals: '++id, &date, mood, updatedAt',
  habits: '++id, name, category, type, areaId, goalId',
  goals: '++id, title, category, areaId, updatedAt',
  quickNotes: '++id, createdAt',
  courses: '++id, semester, name, status',
  achievements: '++id, type, title, createdAt',
  vaultConfig: 'id',
  vaultItems: '++id, updatedAt',
  countdowns: '++id, targetDate, updatedAt',
  focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
  lifeAreas: '++id, name, createdAt',
  tasks: '++id, date, status, priority, eisenhower, areaId, goalId, githubIssueId, updatedAt',
  people: '++id, name, relation, birthday, lastContactAt, updatedAt',
  whiteboards: '++id, title, areaId, updatedAt',
  userProfile: 'id',
});

// Version 13: Chuyển sang trình soạn thảo Tiptap 3 (docJson không index) & bảo toàn link Google Docs cũ
db.version(13)
  .stores({
    pages: '++id, title, parentId, isPinned, *tags, entityType, areaId, updatedAt',
    events: '++id, date, title, *tags',
    journals: '++id, &date, mood, updatedAt',
    habits: '++id, name, category, type, areaId, goalId',
    goals: '++id, title, category, areaId, updatedAt',
    quickNotes: '++id, createdAt',
    courses: '++id, semester, name, status',
    achievements: '++id, type, title, createdAt',
    vaultConfig: 'id',
    vaultItems: '++id, updatedAt',
    countdowns: '++id, targetDate, updatedAt',
    focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
    lifeAreas: '++id, name, createdAt',
    tasks: '++id, date, status, priority, eisenhower, areaId, goalId, githubIssueId, updatedAt',
    people: '++id, name, relation, birthday, lastContactAt, updatedAt',
    whiteboards: '++id, title, areaId, updatedAt',
    userProfile: 'id',
  })
  .upgrade(async (tx) => {
    await tx
      .table('pages')
      .toCollection()
      .modify((p: Page) => {
        if (!p.googleDocId && Array.isArray(p.content)) {
          const found = p.content.find(
            (b) => b && typeof b === 'object' && b.type === 'googleDoc' && b.props?.docId
          );
          if (found) {
            const docId = String(found.props.docId);
            p.googleDocId = docId;
            p.googleDocUrl = String(
              found.props.url ||
                `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`
            );
            p.googleDocTitle = String(found.props.title || p.title || 'Google Docs');
          }
        }
      });
  });

// Version 14: Thêm 4 bảng Tài chính cá nhân (VND integer, updatedAt, soft-delete deletedAt)
db.version(14).stores({
  pages: '++id, title, parentId, isPinned, *tags, entityType, areaId, updatedAt',
  events: '++id, date, title, *tags',
  journals: '++id, &date, mood, updatedAt',
  habits: '++id, name, category, type, areaId, goalId',
  goals: '++id, title, category, areaId, updatedAt',
  quickNotes: '++id, createdAt',
  courses: '++id, semester, name, status',
  achievements: '++id, type, title, createdAt',
  vaultConfig: 'id',
  vaultItems: '++id, updatedAt',
  countdowns: '++id, targetDate, updatedAt',
  focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
  lifeAreas: '++id, name, createdAt',
  tasks: '++id, date, status, priority, eisenhower, areaId, goalId, githubIssueId, updatedAt',
  people: '++id, name, relation, birthday, lastContactAt, updatedAt',
  whiteboards: '++id, title, areaId, updatedAt',
  userProfile: 'id',
  financeTransactions: 'id, date, monthKey, type, bucket, categoryId, walletId, updatedAt, deletedAt',
  financeCategories: 'id, type, defaultBucket, sortOrder, updatedAt, deletedAt',
  financeBudgets: 'id, monthKey, updatedAt, deletedAt',
  financeRecurring: 'id, nextDueDate, active, updatedAt, deletedAt',
});

// Version 15: Thêm bảng Công nợ (Vay / Mượn) financeDebts
db.version(15).stores({
  pages: '++id, title, parentId, isPinned, *tags, entityType, areaId, updatedAt',
  events: '++id, date, title, *tags',
  journals: '++id, &date, mood, updatedAt',
  habits: '++id, name, category, type, areaId, goalId',
  goals: '++id, title, category, areaId, updatedAt',
  quickNotes: '++id, createdAt',
  courses: '++id, semester, name, status',
  achievements: '++id, type, title, createdAt',
  vaultConfig: 'id',
  vaultItems: '++id, updatedAt',
  countdowns: '++id, targetDate, updatedAt',
  focusSessions: '++id, startedAt, mode, completed, taskId, areaId, goalId',
  lifeAreas: '++id, name, createdAt',
  tasks: '++id, date, status, priority, eisenhower, areaId, goalId, githubIssueId, updatedAt',
  people: '++id, name, relation, birthday, lastContactAt, updatedAt',
  whiteboards: '++id, title, areaId, updatedAt',
  userProfile: 'id',
  financeTransactions: 'id, date, monthKey, type, bucket, categoryId, walletId, updatedAt, deletedAt',
  financeCategories: 'id, type, defaultBucket, sortOrder, updatedAt, deletedAt',
  financeBudgets: 'id, monthKey, updatedAt, deletedAt',
  financeRecurring: 'id, nextDueDate, active, updatedAt, deletedAt',
  financeDebts: 'id, type, status, dueDate, walletId, updatedAt, deletedAt',
});

const DEFAULT_LIFE_AREAS: Array<Omit<LifeArea, 'id' | 'createdAt'>> = [
  { name: 'Đại học & GPA', color: '#3b82f6', icon: '🎓' },
  { name: 'Code & Kỹ năng', color: '#8b5cf6', icon: '💻' },
  { name: 'Sức khỏe', color: '#10b981', icon: '💪' },
  { name: 'Cá nhân & Tiếng Anh', color: '#e46548', icon: '🌱' },
];

let areasSeedPromise: Promise<void> | null = null;

export function ensureDefaultLifeAreas(): Promise<void> {
  if (!areasSeedPromise) {
    areasSeedPromise = (async () => {
      const count = await db.lifeAreas.count();
      if (count === 0) {
        const now = Date.now();
        await db.lifeAreas.bulkAdd(
          DEFAULT_LIFE_AREAS.map((a, idx) => ({
            ...a,
            createdAt: now + idx,
          }))
        );
      }
    })();
  }
  return areasSeedPromise;
}

export { db };

function extractTextFromTiptapTree(node: any): string {
  if (!node || typeof node !== 'object') return '';
  let text = '';
  if (typeof node.text === 'string') {
    text += node.text + ' ';
  }
  if (typeof node.attrs?.latex === 'string') {
    text += node.attrs.latex + ' ';
  }
  if (typeof node.attrs?.front === 'string') {
    text += node.attrs.front + ' ';
  }
  if (typeof node.attrs?.back === 'string') {
    text += node.attrs.back + ' ';
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      text += extractTextFromTiptapTree(child) + ' ';
    }
  }
  return text;
}

export function extractTextFromBlocks(blocks: any): string {
  if (blocks && typeof blocks === 'object' && !Array.isArray(blocks) && blocks.type === 'doc') {
    return extractTextFromTiptapTree(blocks);
  }
  if (!Array.isArray(blocks)) return '';
  let text = '';
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    if (Array.isArray(block.content)) {
      for (const item of block.content) {
        if (typeof item?.text === 'string') {
          text += item.text + ' ';
        }
      }
    }
    if (block.props?.title) {
      text += block.props.title + ' ';
    }
    if (block.props?.formula) {
      text += block.props.formula + ' ';
    }
    if (Array.isArray(block.children) && block.children.length > 0) {
      text += extractTextFromBlocks(block.children) + ' ';
    }
  }
  return text;
}

export function extractTextFromPage(
  page?: Pick<Page, 'docJson' | 'content' | 'summary' | 'googleDocTitle'> | null
): string {
  if (!page) return '';
  const parts: string[] = [];
  if (page.summary) parts.push(page.summary);
  if (page.docJson && page.docJson.type === 'doc') {
    parts.push(extractTextFromTiptapTree(page.docJson));
  } else if (Array.isArray(page.content) && page.content.length > 0) {
    parts.push(extractTextFromBlocks(page.content));
  }
  if (page.googleDocTitle) parts.push(page.googleDocTitle);
  return parts.join(' ').trim();
}

const LAST_BACKUP_KEY = 'local_notion_last_backup';

export function getDaysSinceLastBackup(): number | null {
  const raw = localStorage.getItem(LAST_BACKUP_KEY);
  if (!raw) return null;
  const diffMs = Date.now() - Number(raw);
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function markBackupDone() {
  localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
}

async function buildFullBackupPayload() {
  const [
    pages,
    events,
    journals,
    habits,
    goals,
    quickNotes,
    courses,
    achievements,
    vaultConfig,
    vaultItems,
    countdowns,
    focusSessions,
    lifeAreas,
    tasks,
    people,
    whiteboards,
    userProfile,
    financeTransactions,
    financeCategories,
    financeBudgets,
    financeRecurring,
    financeDebts,
  ] = await Promise.all([
    db.pages.toArray(),
    db.events.toArray(),
    db.journals.toArray(),
    db.habits.toArray(),
    db.goals.toArray(),
    db.quickNotes.toArray(),
    db.courses.toArray(),
    db.achievements.toArray(),
    db.vaultConfig.toArray(),
    db.vaultItems.toArray(),
    db.countdowns.toArray(),
    db.focusSessions.toArray(),
    db.lifeAreas.toArray(),
    db.tasks.toArray(),
    db.people.toArray(),
    db.whiteboards.toArray(),
    db.userProfile.toArray(),
    db.financeTransactions.toArray(),
    db.financeCategories.toArray(),
    db.financeBudgets.toArray(),
    db.financeRecurring.toArray(),
    db.financeDebts.toArray(),
  ]);
  return {
    pages,
    events,
    journals,
    habits,
    goals,
    quickNotes,
    courses,
    achievements,
    vaultConfig,
    vaultItems,
    countdowns,
    focusSessions,
    lifeAreas,
    tasks,
    people,
    whiteboards,
    userProfile,
    financeTransactions,
    financeCategories,
    financeBudgets,
    financeRecurring,
    financeDebts,
  };
}

export async function exportDatabase() {
  const payload = await buildFullBackupPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `local-notion-backup-${getTodayKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  markBackupDone();
}

export async function syncToLocalFolder(): Promise<string> {
  const picker = (window as any).showDirectoryPicker;
  if (typeof picker !== 'function') {
    await exportDatabase();
    return 'Trình duyệt hiện tại chưa hỗ trợ ghi trực tiếp thư mục, đã tự động tải file Backup JSON về máy.';
  }

  const dirHandle = await picker({ mode: 'readwrite' });
  const payload = await buildFullBackupPayload();

  const jsonHandle = await dirHandle.getFileHandle('local-notion-backup.json', {
    create: true,
  });
  const jsonWritable = await jsonHandle.createWritable();
  await jsonWritable.write(JSON.stringify(payload, null, 2));
  await jsonWritable.close();

  if (payload.journals.length > 0) {
    const journalDir = await dirHandle.getDirectoryHandle('journals', {
      create: true,
    });
    for (const j of payload.journals) {
      const mdHandle = await journalDir.getFileHandle(`${j.date}.md`, {
        create: true,
      });
      const mdWritable = await mdHandle.createWritable();
      const moodInfo = MOOD_META[j.mood] || MOOD_META.neutral;
      const mdText = [
        `# Nhật ký ngày ${j.date}`,
        `- **Tâm trạng:** ${moodInfo.emoji} ${moodInfo.label}`,
        `- **Giấc ngủ:** ${j.sleepHours} giờ`,
        '',
        '## Điểm sáng trong ngày',
        j.isLocked ? '_(Nội dung đã khóa mã hóa E2EE)_' : j.highlights || '_(Chưa ghi)_',
        '',
        '## Nhật ký tự do',
        j.isLocked ? '_(Nội dung đã khóa mã hóa E2EE)_' : j.content || '_(Chưa ghi)_',
        '',
      ].join('\n');
      await mdWritable.write(mdText);
      await mdWritable.close();
    }
  }

  markBackupDone();
  return `Đã đồng bộ thành công backup.json và ${payload.journals.length} file nhật ký (.md) vào thư mục đã chọn!`;
}

export async function importDatabase(file: File) {
  const text = await file.text();
  const parsed = JSON.parse(text);

  const pages: Page[] = Array.isArray(parsed) ? parsed : parsed.pages || [];
  const events: CalendarEvent[] = Array.isArray(parsed?.events) ? parsed.events : [];
  const journals: JournalEntry[] = Array.isArray(parsed?.journals) ? parsed.journals : [];
  const habits: Habit[] = Array.isArray(parsed?.habits) ? parsed.habits : [];
  const goals: Goal[] = Array.isArray(parsed?.goals) ? parsed.goals : [];
  const quickNotes: QuickNote[] = Array.isArray(parsed?.quickNotes) ? parsed.quickNotes : [];
  const courses: Course[] = Array.isArray(parsed?.courses) ? parsed.courses : [];
  const achievements: Achievement[] = Array.isArray(parsed?.achievements) ? parsed.achievements : [];
  const vaultConfig: VaultConfig[] = Array.isArray(parsed?.vaultConfig) ? parsed.vaultConfig : [];
  const vaultItems: EncryptedVaultItem[] = Array.isArray(parsed?.vaultItems) ? parsed.vaultItems : [];
  const countdowns: CountdownItem[] = Array.isArray(parsed?.countdowns) ? parsed.countdowns : [];
  const focusSessions: FocusSession[] = Array.isArray(parsed?.focusSessions) ? parsed.focusSessions : [];
  const lifeAreas: LifeArea[] = Array.isArray(parsed?.lifeAreas) ? parsed.lifeAreas : [];
  const tasks: TaskItem[] = Array.isArray(parsed?.tasks) ? parsed.tasks : [];
  const people: PersonContact[] = Array.isArray(parsed?.people) ? parsed.people : [];
  const whiteboards: WhiteboardMeta[] = Array.isArray(parsed?.whiteboards) ? parsed.whiteboards : [];
  const userProfile: UserProfile[] = Array.isArray(parsed?.userProfile) ? parsed.userProfile : [];
  const financeTransactions: FinanceTransaction[] = Array.isArray(parsed?.financeTransactions)
    ? parsed.financeTransactions
    : [];
  const financeCategories: FinanceCategory[] = Array.isArray(parsed?.financeCategories)
    ? parsed.financeCategories
    : [];
  const financeBudgets: FinanceBudget[] = Array.isArray(parsed?.financeBudgets)
    ? parsed.financeBudgets
    : [];
  const financeRecurring: FinanceRecurring[] = Array.isArray(parsed?.financeRecurring)
    ? parsed.financeRecurring
    : [];
  const financeDebts: FinanceDebt[] = Array.isArray(parsed?.financeDebts)
    ? parsed.financeDebts
    : [];

  await db.transaction(
    'rw',
    [
      db.pages,
      db.events,
      db.journals,
      db.habits,
      db.goals,
      db.quickNotes,
      db.courses,
      db.achievements,
      db.vaultConfig,
      db.vaultItems,
      db.countdowns,
      db.focusSessions,
      db.lifeAreas,
      db.tasks,
      db.people,
      db.whiteboards,
      db.userProfile,
      db.financeTransactions,
      db.financeCategories,
      db.financeBudgets,
      db.financeRecurring,
      db.financeDebts,
    ],
    async () => {
      for (const page of pages) {
        const { id, ...rest } = page;
        await db.pages.add({
          title: rest.title || 'Không tiêu đề',
          content: Array.isArray(rest.content) ? rest.content : [],
          docJson:
            rest.docJson && rest.docJson.type === 'doc' ? rest.docJson : undefined,
          contentVersion: rest.contentVersion,
          wordCount: typeof rest.wordCount === 'number' ? rest.wordCount : undefined,
          parentId: rest.parentId ?? null,
          isPinned: Boolean(rest.isPinned),
          tags: Array.isArray(rest.tags) ? rest.tags : [],
          googleDocId: rest.googleDocId,
          googleDocUrl: rest.googleDocUrl,
          googleDocTitle: rest.googleDocTitle,
          googleDocSyncedAt: rest.googleDocSyncedAt,
          entityType: rest.entityType || 'doc',
          areaId: rest.areaId ?? null,
          summary: rest.summary || '',
          isLocked: Boolean(rest.isLocked),
          encryptedIv: rest.encryptedIv,
          encryptedBody: rest.encryptedBody,
          updatedAt: rest.updatedAt || Date.now(),
        });
      }
      for (const ev of events) {
        const { id, ...rest } = ev;
        if (rest.date && rest.title) {
          await db.events.add({
            date: rest.date,
            title: rest.title,
            tags: Array.isArray(rest.tags) ? rest.tags : [],
            note: rest.note || '',
            todos: Array.isArray(rest.todos) ? rest.todos : [],
          });
        }
      }
      for (const j of journals) {
        const { id, ...rest } = j;
        if (rest.date) {
          const exists = await db.journals.where('date').equals(rest.date).first();
          if (!exists) {
            await db.journals.add({
              date: rest.date,
              mood: MOOD_META[rest.mood] ? rest.mood : 'neutral',
              sleepHours: rest.sleepHours ?? 7,
              highlights: rest.highlights || '',
              content: rest.content || '',
              energy: rest.energy,
              stress: rest.stress,
              inboxItems: Array.isArray(rest.inboxItems) ? rest.inboxItems : [],
              isLocked: Boolean(rest.isLocked),
              encryptedIv: rest.encryptedIv,
              encryptedBody: rest.encryptedBody,
              updatedAt: rest.updatedAt || Date.now(),
            });
          }
        }
      }
      for (const h of habits) {
        const { id, ...rest } = h;
        if (rest.name) {
          await db.habits.add({
            name: rest.name,
            category: rest.category || 'Chung',
            completedDates: Array.isArray(rest.completedDates) ? rest.completedDates : [],
            createdAt: rest.createdAt || Date.now(),
            type: rest.type === 'quit' ? 'quit' : 'build',
            quitStartDate: rest.quitStartDate,
            areaId: rest.areaId ?? null,
            goalId: rest.goalId ?? null,
          });
        }
      }
      for (const g of goals) {
        const { id, ...rest } = g;
        if (rest.title) {
          await db.goals.add({
            title: rest.title,
            category: rest.category || 'Cá nhân',
            currentValue: rest.currentValue ?? 0,
            targetValue: rest.targetValue ?? 100,
            unit: rest.unit || '',
            milestones: Array.isArray(rest.milestones) ? rest.milestones : [],
            updatedAt: rest.updatedAt || Date.now(),
            areaId: rest.areaId ?? null,
            deadline: rest.deadline,
          });
        }
      }
      for (const qn of quickNotes) {
        const { id, ...rest } = qn;
        if (rest.text) {
          await db.quickNotes.add({
            text: rest.text,
            createdAt: rest.createdAt || Date.now(),
          });
        }
      }
      for (const c of courses) {
        const { id, ...rest } = c;
        if (rest.name) await db.courses.add(rest);
      }
      for (const a of achievements) {
        const { id, ...rest } = a;
        if (rest.title) await db.achievements.add(rest);
      }
      if (vaultConfig.length > 0) {
        const existingCfg = await db.vaultConfig.get('main');
        if (!existingCfg) {
          await db.vaultConfig.put(vaultConfig[0]);
          for (const vi of vaultItems) {
            const { id, ...rest } = vi;
            await db.vaultItems.add(rest);
          }
        }
      }
      for (const cd of countdowns) {
        const { id, ...rest } = cd;
        if (rest.title && rest.targetDate) {
          await db.countdowns.add({
            title: rest.title,
            targetDate: rest.targetDate,
            category: rest.category || 'Deadline',
            color: rest.color || 'coral',
            updatedAt: rest.updatedAt || Date.now(),
          });
        }
      }
      for (const fs of focusSessions) {
        const { id, ...rest } = fs;
        if (rest.startedAt && rest.durationSec > 0) {
          await db.focusSessions.add({
            taskTitle: rest.taskTitle || 'Phiên tập trung',
            mode: rest.mode || 'pomodoro',
            startedAt: rest.startedAt,
            durationSec: rest.durationSec,
            completed: Boolean(rest.completed),
            taskId: rest.taskId ?? null,
            areaId: rest.areaId ?? null,
            goalId: rest.goalId ?? null,
          });
        }
      }
      for (const area of lifeAreas) {
        const { id, ...rest } = area;
        if (rest.name) {
          await db.lifeAreas.add({
            name: rest.name,
            color: rest.color || '#635336',
            icon: rest.icon || '📌',
            createdAt: rest.createdAt || Date.now(),
          });
        }
      }
      for (const t of tasks) {
        const { id, ...rest } = t;
        if (rest.title) {
          await db.tasks.add({
            title: rest.title,
            date: rest.date,
            startTime: rest.startTime,
            durationMin: rest.durationMin ?? 30,
            priority: rest.priority || 'should',
            eisenhower: rest.eisenhower || 'q2',
            status: rest.status || 'todo',
            areaId: rest.areaId ?? null,
            goalId: rest.goalId ?? null,
            estimatedPomos: rest.estimatedPomos ?? 1,
            completedPomos: rest.completedPomos ?? 0,
            note: rest.note || '',
            githubIssueId: rest.githubIssueId,
            githubUrl: rest.githubUrl,
            updatedAt: rest.updatedAt || Date.now(),
          });
        }
      }
      for (const p of people) {
        const { id, ...rest } = p;
        if (rest.name) {
          await db.people.add({
            name: rest.name,
            relation: rest.relation || 'Bạn bè',
            birthday: rest.birthday,
            contactInfo: rest.contactInfo || '',
            lastContactAt: rest.lastContactAt,
            remindEveryDays: rest.remindEveryDays ?? 30,
            talkingPoints: rest.talkingPoints || '',
            privateNotes: rest.privateNotes || '',
            isNoteLocked: Boolean(rest.isNoteLocked),
            encryptedIv: rest.encryptedIv,
            encryptedNotes: rest.encryptedNotes,
            updatedAt: rest.updatedAt || Date.now(),
          });
        }
      }
      for (const wb of whiteboards) {
        const { id, ...rest } = wb;
        if (rest.title) {
          await db.whiteboards.add({
            title: rest.title,
            areaId: rest.areaId ?? null,
            driveFileId: rest.driveFileId,
            elementCount: rest.elementCount ?? 0,
            updatedAt: rest.updatedAt || Date.now(),
          });
        }
      }
      if (userProfile.length > 0) {
        const existingProfile = await db.userProfile.get('main');
        if (!existingProfile) {
          await db.userProfile.put({
            ...userProfile[0],
            id: 'main',
            updatedAt: userProfile[0].updatedAt || Date.now(),
          });
        }
      }
      for (const cat of financeCategories) {
        if (cat && typeof cat.id === 'string' && cat.name) {
          await db.financeCategories.put({
            ...cat,
            updatedAt: cat.updatedAt || Date.now(),
            deletedAt: cat.deletedAt ?? null,
          });
        }
      }
      for (const bud of financeBudgets) {
        if (bud && typeof bud.id === 'string') {
          await db.financeBudgets.put({
            ...bud,
            incomeTarget: Math.max(0, Math.round(Number(bud.incomeTarget) || 0)),
            fixedLimit: Math.max(0, Math.round(Number(bud.fixedLimit) || 0)),
            sinkingLimit: Math.max(0, Math.round(Number(bud.sinkingLimit) || 0)),
            flexLimit: Math.max(0, Math.round(Number(bud.flexLimit) || 0)),
            updatedAt: bud.updatedAt || Date.now(),
            deletedAt: bud.deletedAt ?? null,
          });
        }
      }
      for (const rec of financeRecurring) {
        if (rec && typeof rec.id === 'string' && rec.title) {
          await db.financeRecurring.put({
            ...rec,
            amount: Math.max(0, Math.round(Number(rec.amount) || 0)),
            updatedAt: rec.updatedAt || Date.now(),
            deletedAt: rec.deletedAt ?? null,
          });
        }
      }
      for (const tx of financeTransactions) {
        if (tx && typeof tx.id === 'string' && tx.date) {
          await db.financeTransactions.put({
            ...tx,
            amount: Math.max(0, Math.round(Number(tx.amount) || 0)),
            monthKey: tx.monthKey || tx.date.slice(0, 7),
            tags: Array.isArray(tx.tags) ? tx.tags : [],
            updatedAt: tx.updatedAt || Date.now(),
            deletedAt: tx.deletedAt ?? null,
          });
        }
      }
      for (const debt of financeDebts) {
        if (debt && typeof debt.id === 'string' && debt.person) {
          const safeAmount = Math.max(0, Math.round(Number(debt.amount) || 0));
          const safePaid = Math.min(
            safeAmount,
            Math.max(0, Math.round(Number(debt.paidAmount) || 0))
          );
          await db.financeDebts.put({
            ...debt,
            type: debt.type === 'receivable' ? 'receivable' : 'payable',
            amount: safeAmount,
            paidAmount: safePaid,
            status:
              debt.status === 'settled' || (safeAmount > 0 && safePaid >= safeAmount)
                ? 'settled'
                : 'open',
            updatedAt: debt.updatedAt || Date.now(),
            deletedAt: debt.deletedAt ?? null,
          });
        }
      }
    }
  );
}
