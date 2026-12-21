import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookHeart,
  Plus,
  Moon,
  Sparkles,
  Trash2,
  Calendar,
  Zap,
  Brain,
  Inbox,
  ArrowUpRight,
  Lock,
  Unlock,
  KeyRound,
  Check,
  X,
  Link2,
} from 'lucide-react';
import {
  db,
  getTodayKey,
  MOOD_META,
  type MoodType,
  type JournalEntry,
  type JournalInboxItem,
} from '../db';
import {
  decryptWithPrivacyKey,
  encryptWithPrivacyKey,
  getSessionPrivacyKey,
  lockPrivacySession,
  PRIVACY_CONFIG_ID,
  resetPrivacyPinAndClearLocked,
  setupPrivacyPin,
  subscribePrivacyLock,
  unlockPrivacyPin,
} from '../utils/privacyCrypto';
import { WikiLinksBar } from './WikiLinksBar';
import { buildAllLinkTargets, type LinkTarget } from '../utils/backlinks';
import { useIsMobile } from '../hooks/useIsMobile';

const SCALE_5 = [1, 2, 3, 4, 5];

interface JournalViewProps {
  onJumpTarget?: (target: LinkTarget) => void;
  onCreatePageFromLink?: (title: string) => void;
}

export function JournalView({
  onJumpTarget,
  onCreatePageFromLink,
}: JournalViewProps) {
  const entries = useLiveQuery(() =>
    db.journals.orderBy('date').reverse().toArray()
  );
  const privacyConfig = useLiveQuery(() =>
    db.vaultConfig.get(PRIVACY_CONFIG_ID)
  );
  const allPages = useLiveQuery(() => db.pages.toArray()) ?? [];
  const allPeople = useLiveQuery(() => db.people.toArray()) ?? [];
  const allGoals = useLiveQuery(() => db.goals.toArray()) ?? [];
  const allBoards = useLiveQuery(() => db.whiteboards.toArray()) ?? [];

  const linkTargets = useMemo(
    () =>
      buildAllLinkTargets({
        pages: allPages,
        people: allPeople,
        goals: allGoals,
        whiteboards: allBoards,
      }),
    [allPages, allPeople, allGoals, allBoards]
  );

  const isMobile = useIsMobile();
  const todayKey = getTodayKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [inboxInput, setInboxInput] = useState('');

  // Trạng thái khóa E2EE
  const [privacyKey, setPrivacyKey] = useState<CryptoKey | null>(() =>
    getSessionPrivacyKey()
  );
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [showPinSetup, setShowPinSetup] = useState(false);

  // Bản nháp đã giải mã cho bài nhật ký đang khóa
  const [decryptedHighlights, setDecryptedHighlights] = useState('');
  const [decryptedContent, setDecryptedContent] = useState('');
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const encryptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return subscribePrivacyLock(() => {
      setPrivacyKey(getSessionPrivacyKey());
    });
  }, []);

  const activeEntry = entries?.find((e) => e.date === selectedDate);

  // Giải mã nội dung bài đang chọn khi có privacyKey
  useEffect(() => {
    let cancelled = false;
    setDecryptError(null);

    if (!activeEntry || !activeEntry.isLocked) {
      setDecryptedHighlights('');
      setDecryptedContent('');
      return;
    }

    if (!privacyKey || !activeEntry.encryptedIv || !activeEntry.encryptedBody) {
      setDecryptedHighlights('');
      setDecryptedContent('');
      return;
    }

    (async () => {
      try {
        const plain = await decryptWithPrivacyKey(
          privacyKey,
          activeEntry.encryptedIv!,
          activeEntry.encryptedBody!
        );
        const parsed = JSON.parse(plain) as {
          highlights?: string;
          content?: string;
        };
        if (!cancelled) {
          setDecryptedHighlights(parsed.highlights || '');
          setDecryptedContent(parsed.content || '');
        }
      } catch {
        if (!cancelled) {
          setDecryptError(
            'Không giải mã được bài viết này (có thể được mã hóa bằng mã PIN cũ).'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeEntry?.id,
    activeEntry?.isLocked,
    activeEntry?.encryptedIv,
    activeEntry?.encryptedBody,
    privacyKey,
  ]);

  // Tự động chọn bài mới nhất nếu ngày đang chọn chưa có
  useEffect(() => {
    if (
      entries &&
      entries.length > 0 &&
      !activeEntry &&
      selectedDate !== todayKey
    ) {
      setSelectedDate(entries[0].date);
    }
  }, [entries, activeEntry, selectedDate, todayKey]);

  useEffect(() => {
    return () => {
      if (encryptTimerRef.current) clearTimeout(encryptTimerRef.current);
    };
  }, []);

  const openOrCreateToday = async () => {
    const existing = await db.journals.where('date').equals(todayKey).first();
    if (!existing) {
      await db.journals.add({
        date: todayKey,
        mood: 'great',
        sleepHours: 7,
        energy: 3,
        stress: 2,
        highlights: '',
        content: '',
        inboxItems: [],
        isLocked: false,
        updatedAt: Date.now(),
      });
    }
    setSelectedDate(todayKey);
  };

  const updateField = useCallback(
    async (patch: Partial<JournalEntry>) => {
      if (!activeEntry?.id) return;
      await db.journals.update(activeEntry.id, {
        ...patch,
        updatedAt: Date.now(),
      });
    },
    [activeEntry?.id]
  );

  // Lưu mã hóa chống giật khi gõ trong bài đã bật khóa E2EE
  const scheduleEncryptedSave = useCallback(
    (entryId: number, nextHighlights: string, nextContent: string) => {
      if (!privacyKey) return;
      if (encryptTimerRef.current) clearTimeout(encryptTimerRef.current);
      encryptTimerRef.current = setTimeout(async () => {
        encryptTimerRef.current = null;
        try {
          const enc = await encryptWithPrivacyKey(
            privacyKey,
            JSON.stringify({
              highlights: nextHighlights,
              content: nextContent,
            })
          );
          await db.journals.update(entryId, {
            highlights: '',
            content: '',
            isLocked: true,
            encryptedIv: enc.iv,
            encryptedBody: enc.ciphertext,
            updatedAt: Date.now(),
          });
        } catch {
          // ignore
        }
      }, 300);
    },
    [privacyKey]
  );

  const handleToggleEntryLock = async () => {
    if (!activeEntry?.id) return;
    setPinError(null);

    if (!privacyConfig) {
      setShowPinSetup(true);
      return;
    }

    if (!privacyKey) {
      setShowPinSetup(true);
      return;
    }

    if (activeEntry.isLocked) {
      // Gỡ khóa: ghi lại văn bản gốc và xóa bản mã hóa
      await db.journals.update(activeEntry.id, {
        isLocked: false,
        highlights: decryptedHighlights,
        content: decryptedContent,
        encryptedIv: undefined,
        encryptedBody: undefined,
        updatedAt: Date.now(),
      });
    } else {
      // Bật khóa E2EE: mã hóa highlights + content và xóa sạch bản rõ khỏi DB
      const enc = await encryptWithPrivacyKey(
        privacyKey,
        JSON.stringify({
          highlights: activeEntry.highlights || '',
          content: activeEntry.content || '',
        })
      );
      setDecryptedHighlights(activeEntry.highlights || '');
      setDecryptedContent(activeEntry.content || '');
      await db.journals.update(activeEntry.id, {
        isLocked: true,
        highlights: '',
        content: '',
        encryptedIv: enc.iv,
        encryptedBody: enc.ciphertext,
        updatedAt: Date.now(),
      });
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    try {
      if (!privacyConfig) {
        if (pinInput !== pinConfirm) {
          setPinError('Mã PIN xác nhận không khớp.');
          return;
        }
        await setupPrivacyPin(pinInput);
      } else {
        await unlockPrivacyPin(pinInput);
      }
      setPinInput('');
      setPinConfirm('');
      setShowPinSetup(false);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Lỗi xác thực PIN');
    }
  };

  const handleResetPin = async () => {
    const ok = window.confirm(
      'Đặt lại mã PIN sẽ xóa nội dung của các bài nhật ký / ghi chú CRM đang khóa bằng PIN cũ (không thể khôi phục vì mã hóa E2EE). Tiếp tục?'
    );
    if (!ok) return;
    await resetPrivacyPinAndClearLocked();
    setPinInput('');
    setPinConfirm('');
    setPinError(null);
    setShowPinSetup(false);
  };

  // Quản lý Hộp thư bắt ý tưởng nhanh (Inbox) trong ngày
  const addInboxItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry?.id || !inboxInput.trim()) return;
    const current = Array.isArray(activeEntry.inboxItems)
      ? activeEntry.inboxItems
      : [];
    const nextItem: JournalInboxItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: inboxInput.trim(),
      done: false,
    };
    await updateField({ inboxItems: [...current, nextItem] });
    setInboxInput('');
  };

  const toggleInboxItem = async (itemId: string) => {
    if (!activeEntry?.id) return;
    const current = Array.isArray(activeEntry.inboxItems)
      ? activeEntry.inboxItems
      : [];
    await updateField({
      inboxItems: current.map((i) =>
        i.id === itemId ? { ...i, done: !i.done } : i
      ),
    });
  };

  const removeInboxItem = async (itemId: string) => {
    if (!activeEntry?.id) return;
    const current = Array.isArray(activeEntry.inboxItems)
      ? activeEntry.inboxItems
      : [];
    await updateField({
      inboxItems: current.filter((i) => i.id !== itemId),
    });
  };

  const promoteInboxToTask = async (item: JournalInboxItem) => {
    if (!activeEntry?.id) return;
    await db.tasks.add({
      title: item.text,
      date: activeEntry.date || todayKey,
      durationMin: 30,
      priority: 'should',
      eisenhower: 'q2',
      status: 'todo',
      estimatedPomos: 1,
      completedPomos: 0,
      note: `Tạo từ hộp thư nhật ký ngày ${activeEntry.date}`,
      updatedAt: Date.now(),
    });
    const current = Array.isArray(activeEntry.inboxItems)
      ? activeEntry.inboxItems
      : [];
    await updateField({
      inboxItems: current.map((i) =>
        i.id === item.id ? { ...i, promotedToTask: true } : i
      ),
    });
  };

  const deleteEntry = async (e: React.MouseEvent, id?: number) => {
    e.stopPropagation();
    if (!id) return;
    await db.journals.delete(id);
  };

  const isLockedView = Boolean(activeEntry?.isLocked && !privacyKey);
  const displayHighlights = activeEntry?.isLocked
    ? decryptedHighlights
    : activeEntry?.highlights || '';
  const displayContent = activeEntry?.isLocked
    ? decryptedContent
    : activeEntry?.content || '';
  const handleInsertWikiLink = (targetTitle: string) => {
    if (!activeEntry?.id || !targetTitle) return;
    const tag = `[[${targetTitle}]]`;
    if (activeEntry.isLocked) {
      const nextContent = decryptedContent ? `${decryptedContent} ${tag}` : tag;
      setDecryptedContent(nextContent);
      scheduleEncryptedSave(activeEntry.id, decryptedHighlights, nextContent);
    } else {
      const cur = activeEntry.content || '';
      void updateField({ content: cur ? `${cur} ${tag}` : tag });
    }
  };

  const combinedWikiText = `${displayHighlights} ${displayContent} ${(
    activeEntry?.inboxItems || []
  )
    .map((i) => i.text)
    .join(' ')}`;

  const inboxItems = Array.isArray(activeEntry?.inboxItems)
    ? activeEntry.inboxItems
    : [];

  return (
    <div className="journal-layout">
      {/* Dải ngày cuộn ngang trên iPhone (thay cột danh sách bên trái) */}
      {isMobile ? (
        <div className="mobile-journal-ribbon-wrap">
          <button
            type="button"
            className="btn-next-pill mobile-journal-today-btn"
            onClick={() => void openOrCreateToday()}
          >
            <Plus size={14} /> Hôm nay
          </button>
          <div className="mobile-journal-ribbon">
            {entries && entries.length > 0 ? (
              entries.map((entry) => {
                const moodInfo = MOOD_META[entry.mood] || MOOD_META.neutral;
                const shortLabel = entry.date.slice(5).split('-').reverse().join('/');
                return (
                  <button
                    key={`mj-${entry.id}`}
                    type="button"
                    className={`mobile-journal-pill ${
                      entry.date === selectedDate ? 'active' : ''
                    }`}
                    onClick={() => setSelectedDate(entry.date)}
                  >
                    <span>{moodInfo.emoji}</span>
                    <span>{entry.date === todayKey ? 'Hôm nay' : shortLabel}</span>
                    {entry.isLocked && <Lock size={11} />}
                  </button>
                );
              })
            ) : (
              <span className="muted-hint" style={{ fontSize: 12.5 }}>
                Bấm + Hôm nay để viết bài đầu tiên
              </span>
            )}
          </div>
        </div>
      ) : (
      /* Cột trái: Timeline các ngày đã viết (Desktop) */
      <div className="journal-timeline">
        <div className="journal-timeline-header">
          <h2>
            <BookHeart size={18} /> Nhật ký
          </h2>
          <button
            type="button"
            className="cal-btn primary"
            onClick={() => void openOrCreateToday()}
          >
            <Plus size={14} /> Hôm nay
          </button>
        </div>

        <div className="timeline-list">
          {entries && entries.length > 0 ? (
            entries.map((entry) => {
              const moodInfo = MOOD_META[entry.mood] || MOOD_META.neutral;
              return (
                <div
                  key={entry.id}
                  className={`timeline-card ${
                    entry.date === selectedDate ? 'active' : ''
                  }`}
                  onClick={() => setSelectedDate(entry.date)}
                >
                  <div className="timeline-card-top">
                    <span className="timeline-date">
                      <Calendar size={12} /> {entry.date}
                    </span>
                    <div className="timeline-card-right">
                      {entry.isLocked && (
                        <span title="Bài viết đã khóa mã hóa E2EE">
                          <Lock size={12} color="var(--accent-coral)" />
                        </span>
                      )}
                      <span title={moodInfo.label}>{moodInfo.emoji}</span>
                      <button
                        type="button"
                        className="todo-del-btn"
                        onClick={(e) => void deleteEntry(e, entry.id)}
                        title="Xóa nhật ký"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <p className="timeline-preview">
                    {entry.isLocked
                      ? '🔒 Nội dung đã được mã hóa riêng tư (E2EE)'
                      : entry.highlights ||
                        entry.content ||
                        'Chưa có nội dung...'}
                  </p>
                </div>
              );
            })
          ) : (
            <div className="muted-hint">
              Chưa có trang nhật ký nào. Bấm &quot;Hôm nay&quot; để bắt đầu ghi lại ngày của bạn.
            </div>
          )}
        </div>
      </div>
      )}

      {/* Cột phải: Trình viết nhật ký nâng cao */}
      <div className="journal-editor-area">
        {activeEntry ? (
          <div className="journal-paper">
            <div className="journal-paper-header" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h1>Nhật ký ngày {activeEntry.date}</h1>
                <span className="muted-hint" style={{ fontSize: 12 }}>
                  {activeEntry.isLocked
                    ? '🔒 Đang bật mã hóa đầu-cuối (AES-GCM)'
                    : 'Tự động lưu cục bộ & đồng bộ Cloud'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className={`cal-btn ${activeEntry.isLocked ? 'primary' : ''}`}
                  onClick={() => void handleToggleEntryLock()}
                  title="Bật hoặc tắt khóa mã hóa riêng tư bằng mã PIN cho trang nhật ký này"
                >
                  {activeEntry.isLocked ? (
                    <>
                      <Unlock size={13} /> Gỡ khóa bài này
                    </>
                  ) : (
                    <>
                      <Lock size={13} /> Khóa E2EE
                    </>
                  )}
                </button>

                {privacyKey && (
                  <button
                    type="button"
                    className="cal-btn"
                    onClick={lockPrivacySession}
                    title="Khóa lại toàn bộ phiên riêng tư (Nhật ký & CRM)"
                  >
                    <KeyRound size={13} /> Khóa phiên
                  </button>
                )}
              </div>
            </div>

            {/* Hộp nhập / tạo mã PIN khi cần */}
            {(showPinSetup || isLockedView) && (
              <form className="privacy-pin-card" onSubmit={handlePinSubmit}>
                <div className="privacy-pin-head">
                  <Lock size={16} color="var(--accent-coral)" />
                  <strong>
                    {!privacyConfig
                      ? 'Thiết lập mã PIN riêng tư (dùng chung cho Nhật ký & CRM)'
                      : 'Nhập mã PIN để mở khóa nội dung mã hóa E2EE'}
                  </strong>
                </div>
                <div className="privacy-pin-row">
                  <input
                    type="password"
                    className="modal-input"
                    placeholder={
                      !privacyConfig
                        ? 'Tạo mã PIN (tối thiểu 4 ký tự)...'
                        : 'Nhập mã PIN riêng tư...'
                    }
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    autoFocus
                    required
                  />
                  {!privacyConfig && (
                    <input
                      type="password"
                      className="modal-input"
                      placeholder="Nhập lại mã PIN..."
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value)}
                      required
                    />
                  )}
                  <button type="submit" className="btn-next-pill">
                    {!privacyConfig ? 'Tạo PIN' : 'Mở khóa'}
                  </button>
                  {showPinSetup && !isLockedView && (
                    <button
                      type="button"
                      className="cal-btn"
                      onClick={() => setShowPinSetup(false)}
                    >
                      Hủy
                    </button>
                  )}
                </div>
                {pinError && <div className="sim-warn">{pinError}</div>}
                {privacyConfig && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => void handleResetPin()}
                    >
                      Quên mã PIN? Đặt lại (xóa nội dung bị khóa)
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Mood & Giấc ngủ */}
            <div className="journal-meta-grid">
              <div className="journal-meta-box">
                <label className="notion-prop-label">Tâm trạng hôm nay</label>
                <div className="mood-picker">
                  {(Object.keys(MOOD_META) as MoodType[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`mood-btn ${
                        activeEntry.mood === m ? 'active' : ''
                      }`}
                      onClick={() => void updateField({ mood: m })}
                    >
                      <span>{MOOD_META[m].emoji}</span>
                      <span>{MOOD_META[m].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="journal-meta-box sleep-box">
                <label className="notion-prop-label">
                  <Moon size={14} /> Giấc ngủ (giờ)
                </label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  className="modal-input"
                  value={activeEntry.sleepHours}
                  onChange={(e) =>
                    void updateField({ sleepHours: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            {/* Thang Năng lượng & Căng thẳng (1 -> 5 kiểu Lunatask) */}
            <div className="journal-wellbeing-grid">
              <div className="wellbeing-box">
                <label className="notion-prop-label">
                  <Zap size={14} color="#d97706" /> Mức năng lượng (1–5)
                </label>
                <div className="scale-pills">
                  {SCALE_5.map((val) => (
                    <button
                      key={`en-${val}`}
                      type="button"
                      className={`scale-pill energy ${
                        (activeEntry.energy ?? 3) === val ? 'active' : ''
                      }`}
                      onClick={() => void updateField({ energy: val })}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="wellbeing-box">
                <label className="notion-prop-label">
                  <Brain size={14} color="#dc2626" /> Mức căng thẳng / Stress (1–5)
                </label>
                <div className="scale-pills">
                  {SCALE_5.map((val) => (
                    <button
                      key={`st-${val}`}
                      type="button"
                      className={`scale-pill stress ${
                        (activeEntry.stress ?? 2) === val ? 'active' : ''
                      }`}
                      onClick={() => void updateField({ stress: val })}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Hộp thư bắt ý tưởng trong ngày (Daily Inbox kiểu Capacities) */}
            <div className="journal-inbox-card">
              <div className="notion-prop-label" style={{ marginBottom: 6 }}>
                <Inbox size={14} /> Hộp thư bắt ý tưởng nhanh (Inbox ngày {activeEntry.date})
              </div>
              <form className="inbox-add-row" onSubmit={addInboxItem}>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="Ghi vội ý tưởng, đầu việc mới nảy ra hoặc link cần đọc (Enter)..."
                  value={inboxInput}
                  onChange={(e) => setInboxInput(e.target.value)}
                />
                <button type="submit" className="cal-btn primary">
                  <Plus size={13} /> Ghi
                </button>
              </form>

              {inboxItems.length > 0 && (
                <div className="inbox-items-list">
                  {inboxItems.map((item) => (
                    <div key={item.id} className="inbox-item-row">
                      <button
                        type="button"
                        className={`habit-check-btn ${item.done ? 'checked' : ''}`}
                        onClick={() => void toggleInboxItem(item.id)}
                      >
                        {item.done && <Check size={12} />}
                      </button>
                      <span
                        className={`inbox-item-text ${
                          item.done ? 'todo-done' : ''
                        }`}
                      >
                        {item.text}
                      </span>
                      {item.promotedToTask ? (
                        <span className="inbox-promoted-tag">Đã đẩy sang Việc</span>
                      ) : (
                        <button
                          type="button"
                          className="inbox-promote-btn"
                          onClick={() => void promoteInboxToTask(item)}
                          title="Chuyển ý tưởng này thành Công việc trong mục Công việc & Tập trung"
                        >
                          <ArrowUpRight size={12} /> Thành việc
                        </button>
                      )}
                      <button
                        type="button"
                        className="todo-del-btn"
                        onClick={() => void removeInboxItem(item.id)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Phần nội dung nhạy cảm (ẩn hoàn toàn nếu đang khóa) */}
            {!isLockedView && (
              <>
                {decryptError && <div className="sim-warn">{decryptError}</div>}

                <div className="journal-block">
                  <label className="notion-prop-label">
                    <Sparkles size={14} /> 3 điều tốt đẹp / Điểm sáng hôm nay
                  </label>
                  <textarea
                    className="journal-textarea"
                    rows={3}
                    placeholder="- Hoàn thành mục tiêu học tập...&#10;- Tập luyện đủ bài...&#10;- Một khoảnh khắc vui trong ngày..."
                    value={displayHighlights}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (activeEntry.isLocked && activeEntry.id) {
                        setDecryptedHighlights(val);
                        scheduleEncryptedSave(
                          activeEntry.id,
                          val,
                          decryptedContent
                        );
                      } else {
                        void updateField({ highlights: val });
                      }
                    }}
                  />
                </div>

                <div className="journal-block">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <label className="notion-prop-label">
                      Nhật ký tự do &amp; Suy ngẫm cuối ngày (gõ <code>[[Tên]]</code> để liên kết)
                    </label>
                    {linkTargets.length > 0 && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Link2 size={12} color="var(--text-muted)" />
                        <select
                          className="task-mini-select"
                          value=""
                          onChange={(e) => {
                            if (e.target.value) handleInsertWikiLink(e.target.value);
                          }}
                          title="Chèn nhanh [[liên kết]] tới Tài liệu, CRM, Mục tiêu hoặc Bảng trắng"
                        >
                          <option value="">+ Chèn [[Liên kết]]...</option>
                          {linkTargets.map((t) => (
                            <option key={`${t.kind}-${t.id}`} value={t.title}>
                              {t.badge}: {t.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <textarea
                    className="journal-textarea tall"
                    rows={10}
                    placeholder="Hôm nay của bạn thế nào? Có điều gì cần rút kinh nghiệm cho ngày mai không..."
                    value={displayContent}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (activeEntry.isLocked && activeEntry.id) {
                        setDecryptedContent(val);
                        scheduleEncryptedSave(
                          activeEntry.id,
                          decryptedHighlights,
                          val
                        );
                      } else {
                        void updateField({ content: val });
                      }
                    }}
                  />
                </div>

                {onJumpTarget && (
                  <WikiLinksBar
                    text={combinedWikiText}
                    onJumpTarget={onJumpTarget}
                    onCreatePageFromLink={onCreatePageFromLink}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <div className="empty-state">
            <BookHeart size={36} />
            <p>Bắt đầu ghi lại nhật ký cho ngày {todayKey}</p>
            <button
              type="button"
              className="cal-btn primary"
              onClick={() => void openOrCreateToday()}
            >
              <Plus size={15} /> Tạo nhật ký hôm nay
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
