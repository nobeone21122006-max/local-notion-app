import {
  db,
  getTodayKey,
  type FinanceBucket,
  type FinanceBudget,
  type FinanceCategory,
  type FinanceDebt,
  type FinanceRecurring,
  type FinanceTransaction,
  type FinanceTxType,
  type FinanceWallet,
} from '../db';

export const FINANCE_CONFIG_BUDGET_ID = '_config';

export const BUCKET_META: Record<
  'fixed' | 'sinking' | 'flex',
  { label: string; short: string; color: string; hint: string }
> = {
  fixed: {
    label: 'Cố định (Fixed)',
    short: 'Cố định',
    color: '#3b82f6',
    hint: 'Nhà trọ, điện nước, 4G, học phí...',
  },
  sinking: {
    label: 'Tích lũy (Sinking)',
    short: 'Tích lũy',
    color: '#8b5cf6',
    hint: 'Quỹ dự phòng, mục tiêu dài hạn, mua đồ lớn...',
  },
  flex: {
    label: 'Linh hoạt (Flex)',
    short: 'Linh hoạt',
    color: '#10b981',
    hint: 'Ăn uống, cà phê, đi lại, giải trí hàng ngày',
  },
};

export const DEFAULT_FINANCE_WALLETS: FinanceWallet[] = [
  {
    id: 'wallet_cash',
    name: 'Tiền mặt',
    icon: '💵',
    kind: 'cash',
    initialBalance: 0,
  },
  {
    id: 'wallet_bank',
    name: 'Ngân hàng',
    icon: '🏦',
    kind: 'bank',
    initialBalance: 0,
  },
  {
    id: 'wallet_ewallet',
    name: 'Ví điện tử',
    icon: '📱',
    kind: 'ewallet',
    initialBalance: 0,
  },
];

export const DEFAULT_FINANCE_CATEGORIES: Array<
  Omit<FinanceCategory, 'updatedAt' | 'deletedAt'>
> = [
  {
    id: 'cat_food',
    name: 'Ăn uống',
    icon: '🍜',
    color: '#e46548',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: [
      'an',
      'com',
      'pho',
      'bun',
      'banh',
      'trua',
      'sang',
      'toi',
      'ca phe',
      'cafe',
      'coffee',
      'tra sua',
      'nuoc',
      'do an',
      'an vat',
      'lau',
      'nuong',
    ],
    isSystem: true,
    sortOrder: 1,
  },
  {
    id: 'cat_transport',
    name: 'Di chuyển',
    icon: '🛵',
    color: '#f59e0b',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: [
      'xang',
      'grab',
      'be',
      'xanh sm',
      'gui xe',
      'xe buyt',
      'bus',
      'sua xe',
      've xe',
      'di chuyen',
    ],
    isSystem: true,
    sortOrder: 2,
  },
  {
    id: 'cat_study',
    name: 'Học tập',
    icon: '📚',
    color: '#2563eb',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: [
      'sach',
      'tai lieu',
      'photo',
      'in an',
      'khoa hoc',
      'hoc phi',
      'but',
      'vo',
      'udemy',
      'coursera',
    ],
    isSystem: true,
    sortOrder: 3,
  },
  {
    id: 'cat_club',
    name: 'CLB & Giao lưu',
    icon: '🎉',
    color: '#ec4899',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: ['clb', 'quy lop', 'sinh nhat', 'qua', 'ban be', 'lien hoan', 'xem phim'],
    isSystem: true,
    sortOrder: 4,
  },
  {
    id: 'cat_shopping',
    name: 'Mua sắm',
    icon: '🛍️',
    color: '#06b6d4',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: ['shopee', 'lazada', 'tiki', 'quan ao', 'giay', 'do dung', 'my pham', 'mua'],
    isSystem: true,
    sortOrder: 5,
  },
  {
    id: 'cat_health',
    name: 'Sức khỏe',
    icon: '💊',
    color: '#10b981',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: ['thuoc', 'kham', 'gym', 'the thao', 'cat toc', 'suc khoe'],
    isSystem: true,
    sortOrder: 6,
  },
  {
    id: 'cat_rent',
    name: 'Nhà trọ & Điện nước',
    icon: '🏠',
    color: '#3b82f6',
    type: 'expense',
    defaultBucket: 'fixed',
    keywords: [
      'nha tro',
      'tien tro',
      'thue phong',
      'tien dien',
      'tien nuoc',
      'wifi',
      'internet',
      '4g',
      'dien thoai',
      'hoa don',
      'rac',
    ],
    isSystem: true,
    sortOrder: 7,
  },
  {
    id: 'cat_sinking',
    name: 'Tích lũy & Dự phòng',
    icon: '🐷',
    color: '#8b5cf6',
    type: 'expense',
    defaultBucket: 'sinking',
    keywords: ['tiet kiem', 'heo dat', 'du phong', 'tich luy', 'gui tiet kiem'],
    isSystem: true,
    sortOrder: 8,
  },
  {
    id: 'cat_other_expense',
    name: 'Chi khác',
    icon: '📦',
    color: '#64748b',
    type: 'expense',
    defaultBucket: 'flex',
    keywords: [],
    isSystem: true,
    sortOrder: 9,
  },
  {
    id: 'cat_income_salary',
    name: 'Lương & Làm thêm',
    icon: '💼',
    color: '#059669',
    type: 'income',
    defaultBucket: 'income',
    keywords: ['luong', 'lam them', 'freelance', 'thuong', 'part time', 'du an'],
    isSystem: true,
    sortOrder: 10,
  },
  {
    id: 'cat_income_allowance',
    name: 'Trợ cấp & Học bổng',
    icon: '🎓',
    color: '#0d9488',
    type: 'income',
    defaultBucket: 'income',
    keywords: ['tro cap', 'hoc bong', 'bo me', 'gia dinh', 'chu cap'],
    isSystem: true,
    sortOrder: 11,
  },
  {
    id: 'cat_income_other',
    name: 'Thu nhập khác',
    icon: '✨',
    color: '#16a34a',
    type: 'income',
    defaultBucket: 'income',
    keywords: ['thu', 'hoan tien', 'ban do', 'lai', 'li xi'],
    isSystem: true,
    sortOrder: 12,
  },
];

export function generateFinanceId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Chuẩn hóa mọi đầu vào số tiền thành số nguyên VND >= 0 (chống NaN, Infinity, số âm).
 */
export function sanitizeVnd(value: unknown): number {
  const num = typeof value === 'string' ? Number(value.replace(/[^\d.-]/g, '')) : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

/**
 * Chuẩn hóa số nguyên có dấu (dùng cho số dư còn lại có thể âm).
 */
export function sanitizeSignedVnd(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num);
}

export function formatVnd(
  amount: number,
  options: { signed?: boolean; hide?: boolean } = {}
): string {
  if (options.hide) return '••••••đ';
  const safe = sanitizeSignedVnd(amount);
  const absFormatted = Math.abs(safe).toLocaleString('vi-VN');
  if (safe < 0) return `-${absFormatted}đ`;
  if (options.signed && safe > 0) return `+${absFormatted}đ`;
  return `${absFormatted}đ`;
}

export function getCurrentMonthKey(): string {
  return getTodayKey().slice(0, 7);
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yRaw, mRaw] = monthKey.split('-').map(Number);
  const y = Number.isFinite(yRaw) ? yRaw : new Date().getFullYear();
  const m = Number.isFinite(mRaw) ? mRaw : new Date().getMonth() + 1;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  return `Tháng ${Number(m)}/${y}`;
}

export function getDaysInMonth(monthKey: string): number {
  const [yRaw, mRaw] = monthKey.split('-').map(Number);
  if (!Number.isFinite(yRaw) || !Number.isFinite(mRaw) || mRaw < 1 || mRaw > 12) {
    return 30;
  }
  return new Date(yRaw, mRaw, 0).getDate();
}

export function buildDateInMonth(monthKey: string, dayOfMonth: number): string {
  const maxDay = getDaysInMonth(monthKey);
  const clamped = Math.min(Math.max(1, Math.round(dayOfMonth || 1)), maxDay);
  return `${monthKey}-${String(clamped).padStart(2, '0')}`;
}

export function formatRelativeDateVi(dateKey: string): string {
  const today = getTodayKey();
  if (dateKey === today) return 'Hôm nay';
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(
    yesterday.getDate()
  ).padStart(2, '0')}`;
  if (dateKey === yKey) return 'Hôm qua';
  const parts = dateKey.split('-');
  if (parts.length === 3) {
    return `${Number(parts[2])} Thg ${Number(parts[1])}`;
  }
  return dateKey;
}

export function stripDiacritics(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

// Singleton promise chống seed trùng dưới React 18 StrictMode
let financeSeedPromise: Promise<void> | null = null;

export function ensureDefaultFinanceData(): Promise<void> {
  if (!financeSeedPromise) {
    financeSeedPromise = (async () => {
      const now = Date.now();
      await db.transaction(
        'rw',
        [db.financeCategories, db.financeBudgets],
        async () => {
          const existingCats = await db.financeCategories.toArray();
          if (existingCats.length === 0) {
            await db.financeCategories.bulkPut(
              DEFAULT_FINANCE_CATEGORIES.map((c) => ({
                ...c,
                updatedAt: now,
                deletedAt: null,
              }))
            );
          }

          const configDoc = await db.financeBudgets.get(FINANCE_CONFIG_BUDGET_ID);
          if (!configDoc) {
            await db.financeBudgets.put({
              id: FINANCE_CONFIG_BUDGET_ID,
              monthKey: '_config',
              cycleStartDay: 1,
              incomeTarget: 0,
              fixedLimit: 0,
              sinkingLimit: 0,
              flexLimit: 0,
              wallets: DEFAULT_FINANCE_WALLETS,
              updatedAt: now,
              deletedAt: null,
            });
          }
        }
      );
    })().catch((err) => {
      // Cho phép thử lại nếu lần đầu thất bại
      financeSeedPromise = null;
      throw err;
    });
  }
  return financeSeedPromise;
}

export interface ParsedQuickTx {
  amount: number;
  type: 'expense' | 'income';
  bucket: 'fixed' | 'sinking' | 'flex' | 'income';
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  walletId: string;
  walletName: string;
  note: string;
  tags: string[];
}

const INCOME_HINT_WORDS = [
  'luong',
  'thuong',
  'tro cap',
  'hoc bong',
  'thu nhap',
  'hoan tien',
  'freelance',
  'li xi',
  'ban do',
  'chu cap',
];

/**
 * Parse 1 dòng nhập tay tiếng Việt bằng regex cục bộ (không gọi AI API):
 * Hỗ trợ: "cà phê 35k #clb ví bank", "1.5tr tiền trọ", "+2tr lương làm thêm", "200.000 ăn trưa momo"
 */
export function parseQuickFinanceInput(
  raw: string,
  categories: FinanceCategory[],
  wallets: FinanceWallet[]
): ParsedQuickTx | null {
  const input = raw.trim();
  if (!input) return null;

  // 1. Tách #tags (hỗ trợ tiếng Việt có dấu)
  const tags: string[] = [];
  const seenTags = new Set<string>();
  const withoutTags = input.replace(
    /#([\p{L}\p{N}_-]{1,32})/gu,
    (_m, tag: string) => {
      const clean = tag.trim();
      const key = clean.toLowerCase();
      if (clean && !seenTags.has(key)) {
        seenTags.add(key);
        tags.push(clean);
      }
      return ' ';
    }
  );

  // 2. Bắt số tiền (ưu tiên có hậu tố tr/m/k/nghin/đ, hoặc chuỗi số phân tách dấu chấm/phẩy >= 1.000)
  let amount = 0;
  let explicitSign: '+' | '-' | null = null;
  let workingText = withoutTags;

  const unitAmountRegex =
    /(^|\s)([+-])?\s*(\d+(?:[.,]\d+)?)\s*(tr(?:ieu|iệu)?|m|k|ngh[iì]n|ng[aà]n)(?=$|\s|[.,;!?])/i;
  const unitMatch = workingText.match(unitAmountRegex);

  if (unitMatch) {
    if (unitMatch[2] === '+' || unitMatch[2] === '-') {
      explicitSign = unitMatch[2];
    }
    const numericStr = unitMatch[3].replace(',', '.');
    const base = Number(numericStr);
    const unit = stripDiacritics(unitMatch[4]);
    const multiplier = unit.startsWith('tr') || unit === 'm' ? 1_000_000 : 1_000;
    amount = sanitizeVnd(base * multiplier);
    workingText = workingText.replace(unitMatch[0], ' ');
  } else {
    const plainAmountRegex =
      /(^|\s)([+-])?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?:\s*(?:đ|d|vnd))?(?=$|\s|[.,;!?])/i;
    const plainMatch = workingText.match(plainAmountRegex);
    if (plainMatch) {
      if (plainMatch[2] === '+' || plainMatch[2] === '-') {
        explicitSign = plainMatch[2];
      }
      const digitsOnly = plainMatch[3].replace(/[.,]/g, '');
      amount = sanitizeVnd(digitsOnly);
      workingText = workingText.replace(plainMatch[0], ' ');
    }
  }

  if (amount <= 0) return null;

  // 3. Nhận diện ví (Tiền mặt / Ngân hàng / Ví điện tử hoặc tên ví do user tự đặt)
  const effectiveWallets = wallets.length > 0 ? wallets : DEFAULT_FINANCE_WALLETS;
  let matchedWallet: FinanceWallet = effectiveWallets[0];

  const walletHintPatterns: Array<{
    regex: RegExp;
    kind: FinanceWallet['kind'];
  }> = [
    {
      regex:
        /(?:^|\s)(?:v[ií]\s*)?(?:bank|ng[aâ]n\s*h[aà]ng|vpbank|vcb|vietcombank|techcombank|tcb|mbbank|mb|bidv|acb|tpbank|ck|chuy[eể]n\s*kho[aả]n)(?=$|\s)/i,
      kind: 'bank',
    },
    {
      regex:
        /(?:^|\s)(?:v[ií]\s*)?(?:momo|zalopay|vnpay|shopeepay|v[ií]\s*[đd]i[eệ]n\s*t[uử]|ewallet)(?=$|\s)/i,
      kind: 'ewallet',
    },
    {
      regex: /(?:^|\s)(?:v[ií]\s*)?(?:ti[eề]n\s*m[aặ]t|tm|cash)(?=$|\s)/i,
      kind: 'cash',
    },
  ];

  let walletMatched = false;
  for (const w of effectiveWallets) {
    const normWalletName = stripDiacritics(w.name).trim();
    if (!normWalletName) continue;
    const escaped = normWalletName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const customRegex = new RegExp(`(?:^|\\s)(?:vi\\s*)?${escaped}(?=$|\\s)`, 'i');
    if (customRegex.test(stripDiacritics(workingText))) {
      matchedWallet = w;
      walletMatched = true;
      break;
    }
  }

  if (!walletMatched) {
    for (const pattern of walletHintPatterns) {
      if (pattern.regex.test(workingText)) {
        const found = effectiveWallets.find((w) => w.kind === pattern.kind);
        if (found) {
          matchedWallet = found;
          workingText = workingText.replace(pattern.regex, ' ');
          walletMatched = true;
          break;
        }
      }
    }
  } else {
    // Gỡ cụm "ví <tên>" ở cuối nếu có để mô tả sạch hơn
    workingText = workingText.replace(/\s+v[ií]\s+\S+$/i, ' ');
  }

  const cleanNote = workingText.replace(/\s+/g, ' ').trim();
  const normalizedNote = stripDiacritics(cleanNote);

  // 4. Đoán loại Chi / Thu
  let txType: 'expense' | 'income' = 'expense';
  if (explicitSign === '+') {
    txType = 'income';
  } else if (explicitSign === '-') {
    txType = 'expense';
  } else if (
    INCOME_HINT_WORDS.some((kw) => normalizedNote.includes(kw))
  ) {
    txType = 'income';
  }

  // 5. Gợi ý danh mục theo từ khóa
  const activeCats = categories.filter((c) => !c.deletedAt && c.type === txType);
  let matchedCat: FinanceCategory | undefined;

  for (const cat of activeCats) {
    const catNameNorm = stripDiacritics(cat.name);
    if (catNameNorm && normalizedNote.includes(catNameNorm)) {
      matchedCat = cat;
      break;
    }
    const keywords = Array.isArray(cat.keywords) ? cat.keywords : [];
    if (keywords.some((kw) => kw && normalizedNote.includes(stripDiacritics(kw)))) {
      matchedCat = cat;
      break;
    }
  }

  if (!matchedCat) {
    matchedCat =
      activeCats.find((c) =>
        txType === 'income'
          ? c.id === 'cat_income_other'
          : c.id === 'cat_other_expense'
      ) || activeCats[0];
  }

  const bucket: 'fixed' | 'sinking' | 'flex' | 'income' =
    txType === 'income'
      ? 'income'
      : matchedCat?.defaultBucket === 'fixed' ||
        matchedCat?.defaultBucket === 'sinking'
      ? matchedCat.defaultBucket
      : 'flex';

  return {
    amount,
    type: txType,
    bucket,
    categoryId: matchedCat?.id || (txType === 'income' ? 'cat_income_other' : 'cat_other_expense'),
    categoryName: matchedCat?.name || (txType === 'income' ? 'Thu nhập khác' : 'Chi khác'),
    categoryIcon: matchedCat?.icon || (txType === 'income' ? '✨' : '📦'),
    walletId: matchedWallet.id,
    walletName: matchedWallet.name,
    note: cleanNote || matchedCat?.name || (txType === 'income' ? 'Thu nhập' : 'Chi tiêu'),
    tags,
  };
}

export interface FinanceMonthMetrics {
  monthKey: string;
  totalIncome: number;
  totalExpense: number;
  netFlow: number;
  fixedSpent: number;
  sinkingSpent: number;
  flexSpent: number;
  fixedLimit: number;
  sinkingLimit: number;
  flexLimit: number;
  flexRemaining: number;
  upcomingFixedTotal: number;
  safeToSpendToday: number;
  daysTotal: number;
  currentDayInCycle: number;
  daysRemaining: number;
  paceTimePct: number;
  paceSpendPct: number;
  paceStatus: 'green' | 'yellow' | 'red';
  paceLabel: string;
}

export function isRecurringPaidInMonth(
  rec: FinanceRecurring,
  monthKey: string,
  activeMonthTxs: FinanceTransaction[]
): boolean {
  if (rec.lastPaidMonthKey === monthKey) return true;
  if (rec.lastPaidDate && rec.lastPaidDate.startsWith(monthKey)) return true;
  return activeMonthTxs.some((tx) => tx.recurringId === rec.id && !tx.deletedAt);
}

/**
 * Tính toàn bộ chỉ số tháng (guard NaN / Infinity / chia cho 0 / transfer không tính vào Thu/Chi).
 */
export function computeFinanceMonthMetrics(params: {
  monthKey: string;
  monthTxs: FinanceTransaction[];
  budget?: FinanceBudget | null;
  recurrings: FinanceRecurring[];
}): FinanceMonthMetrics {
  const { monthKey, monthTxs, budget, recurrings } = params;
  const activeTxs = monthTxs.filter((tx) => !tx.deletedAt);

  let totalIncome = 0;
  let totalExpense = 0;
  let fixedSpent = 0;
  let sinkingSpent = 0;
  let flexSpent = 0;

  for (const tx of activeTxs) {
    const amt = sanitizeVnd(tx.amount);
    if (tx.type === 'income') {
      totalIncome += amt;
    } else if (tx.type === 'expense') {
      totalExpense += amt;
      if (tx.bucket === 'fixed') fixedSpent += amt;
      else if (tx.bucket === 'sinking') sinkingSpent += amt;
      else flexSpent += amt;
    }
    // Chuyển ví (type === 'transfer') cố ý KHÔNG cộng vào Thu hay Chi
  }

  const fixedLimit = sanitizeVnd(budget?.fixedLimit);
  const sinkingLimit = sanitizeVnd(budget?.sinkingLimit);
  const flexLimit = sanitizeVnd(budget?.flexLimit);

  const flexRemaining = flexLimit - flexSpent;

  const daysTotal = Math.max(1, getDaysInMonth(monthKey));
  const currentMonth = getCurrentMonthKey();
  const todayDay = new Date().getDate();

  let currentDayInCycle = daysTotal;
  let daysRemaining = 1;

  if (monthKey === currentMonth) {
    currentDayInCycle = Math.min(Math.max(1, todayDay), daysTotal);
    daysRemaining = Math.max(1, daysTotal - currentDayInCycle + 1);
  } else if (monthKey > currentMonth) {
    currentDayInCycle = 1;
    daysRemaining = daysTotal;
  } else {
    currentDayInCycle = daysTotal;
    daysRemaining = 1;
  }

  // Khoản cố định sắp đến hạn chưa thanh toán trong kỳ này
  const upcomingFixedTotal = recurrings
    .filter(
      (r) =>
        !r.deletedAt &&
        r.active &&
        r.type === 'expense' &&
        r.bucket === 'fixed' &&
        !isRecurringPaidInMonth(r, monthKey, activeTxs)
    )
    .reduce((sum, r) => sum + sanitizeVnd(r.amount), 0);

  // Công thức: (Quỹ linh hoạt còn lại - Khoản cố định sắp đến hạn) / Số ngày còn lại
  const rawSafeToday = (flexRemaining - upcomingFixedTotal) / Math.max(1, daysRemaining);
  const safeToSpendToday = Number.isFinite(rawSafeToday)
    ? Math.floor(rawSafeToday)
    : 0;

  const paceTimePct = Math.min(100, Math.max(0, Math.round((currentDayInCycle / daysTotal) * 100)));
  const paceSpendPct =
    flexLimit > 0
      ? Math.max(0, Math.round((flexSpent / flexLimit) * 100))
      : flexSpent > 0
      ? 100
      : 0;

  let paceStatus: 'green' | 'yellow' | 'red' = 'green';
  let paceLabel = 'Đang trong tầm kiểm soát (Xanh)';

  if (flexLimit <= 0 && flexSpent === 0) {
    paceStatus = 'green';
    paceLabel = 'Chưa đặt hạn mức Linh hoạt (vào tab Kế hoạch)';
  } else if (paceSpendPct > 100 || paceSpendPct > paceTimePct + 15) {
    paceStatus = 'red';
    paceLabel =
      paceSpendPct > 100
        ? 'Đã vượt hạn mức Linh hoạt (Đỏ)'
        : 'Chi nhanh hơn tiến độ ngày (Đỏ)';
  } else if (paceSpendPct > paceTimePct + 5) {
    paceStatus = 'yellow';
    paceLabel = 'Tốc độ chi hơi nhanh (Vàng)';
  }

  return {
    monthKey,
    totalIncome,
    totalExpense,
    netFlow: totalIncome - totalExpense,
    fixedSpent,
    sinkingSpent,
    flexSpent,
    fixedLimit,
    sinkingLimit,
    flexLimit,
    flexRemaining,
    upcomingFixedTotal,
    safeToSpendToday,
    daysTotal,
    currentDayInCycle,
    daysRemaining,
    paceTimePct,
    paceSpendPct,
    paceStatus,
    paceLabel,
  };
}

/**
 * Chuẩn hóa số tiền và phần đã trả/thu của Công nợ, luôn đảm bảo 0 <= paidAmount <= amount.
 */
export function normalizeDebtAmounts(
  rawAmount: unknown,
  rawPaidAmount: unknown
): { amount: number; paidAmount: number; remaining: number } {
  const amount = sanitizeVnd(rawAmount);
  const paidAmount = Math.min(amount, sanitizeVnd(rawPaidAmount));
  const remaining = Math.max(0, amount - paidAmount);
  return { amount, paidAmount, remaining };
}

export function computeDebtTotals(debts: FinanceDebt[]): {
  payableTotal: number;
  receivableTotal: number;
  openCount: number;
} {
  let payableTotal = 0;
  let receivableTotal = 0;
  let openCount = 0;

  for (const debt of debts) {
    if (debt.deletedAt || debt.status !== 'open') continue;
    const { remaining } = normalizeDebtAmounts(debt.amount, debt.paidAmount);
    if (remaining <= 0) continue;
    openCount += 1;
    if (debt.type === 'payable') {
      payableTotal += remaining;
    } else {
      receivableTotal += remaining;
    }
  }

  return { payableTotal, receivableTotal, openCount };
}

export function computeWalletBalances(
  wallets: FinanceWallet[],
  allTxs: FinanceTransaction[],
  debts: FinanceDebt[] = []
): Array<FinanceWallet & { balance: number }> {
  const balances = new Map<string, number>();
  for (const w of wallets) {
    balances.set(w.id, sanitizeSignedVnd(w.initialBalance));
  }

  for (const tx of allTxs) {
    if (tx.deletedAt) continue;
    const amt = sanitizeVnd(tx.amount);
    if (tx.type === 'income') {
      balances.set(tx.walletId, (balances.get(tx.walletId) ?? 0) + amt);
    } else if (tx.type === 'expense') {
      balances.set(tx.walletId, (balances.get(tx.walletId) ?? 0) - amt);
    } else if (tx.type === 'transfer') {
      balances.set(tx.walletId, (balances.get(tx.walletId) ?? 0) - amt);
      if (tx.toWalletId) {
        balances.set(tx.toWalletId, (balances.get(tx.toWalletId) ?? 0) + amt);
      }
    }
  }

  // Công nợ có liên kết ví: chỉ cập nhật số dư ví thực tế (KHÔNG cộng/trừ vào Tổng Thu/Chi hay Pace Bar)
  // - payable (đi vay): tiền vào ví +amount, trả dần -paidAmount => hiệu ròng +(amount - paidAmount)
  // - receivable (cho vay): tiền ra ví -amount, thu dần +paidAmount => hiệu ròng -(amount - paidAmount)
  for (const debt of debts) {
    if (debt.deletedAt || !debt.walletId) continue;
    if (!balances.has(debt.walletId)) continue;
    const { remaining } = normalizeDebtAmounts(debt.amount, debt.paidAmount);
    if (remaining <= 0) continue;
    const delta = debt.type === 'payable' ? remaining : -remaining;
    balances.set(debt.walletId, (balances.get(debt.walletId) ?? 0) + delta);
  }

  return wallets.map((w) => ({
    ...w,
    balance: balances.get(w.id) ?? 0,
  }));
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFinanceTransactionsCsv(
  txs: FinanceTransaction[],
  categories: FinanceCategory[],
  wallets: FinanceWallet[],
  monthLabel: string
): void {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const headers = [
    'Ngày',
    'Loại',
    'Giỏ ngân sách',
    'Danh mục',
    'Số tiền (VND)',
    'Ví nguồn',
    'Ví đích',
    'Mô tả',
    'Tags',
  ];

  const rows = txs
    .filter((tx) => !tx.deletedAt)
    .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt - a.updatedAt))
    .map((tx) => {
      const typeLabel =
        tx.type === 'income' ? 'Thu' : tx.type === 'transfer' ? 'Chuyển ví' : 'Chi';
      const bucketLabel =
        tx.bucket === 'fixed'
          ? 'Cố định'
          : tx.bucket === 'sinking'
          ? 'Tích lũy'
          : tx.bucket === 'flex'
          ? 'Linh hoạt'
          : tx.bucket === 'income'
          ? 'Thu nhập'
          : 'Chuyển ví';
      const cat = catMap.get(tx.categoryId);
      const fromW = walletMap.get(tx.walletId);
      const toW = tx.toWalletId ? walletMap.get(tx.toWalletId) : null;
      return [
        tx.date,
        typeLabel,
        bucketLabel,
        tx.type === 'transfer' ? 'Chuyển ví nội bộ' : cat?.name || tx.categoryId,
        tx.type === 'expense' ? -sanitizeVnd(tx.amount) : sanitizeVnd(tx.amount),
        fromW?.name || tx.walletId,
        toW?.name || '',
        tx.note,
        (tx.tags || []).map((t) => `#${t}`).join(' '),
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  // Prefix UTF-8 BOM (\uFEFF) để Excel hiển thị đúng tiếng Việt
  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tai-chinh-${monthLabel.replace(/[^a-zA-Z0-9_-]+/g, '-')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
