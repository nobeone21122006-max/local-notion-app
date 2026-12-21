// src/components/CrmView.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Users,
  Plus,
  Cake,
  PhoneCall,
  CheckCircle2,
  Lock,
  Unlock,
  KeyRound,
  Trash2,
  Edit3,
  Search,
  X,
  MessageSquare,
  CalendarPlus,
} from 'lucide-react';
import { db, getTodayKey, type PersonContact } from '../db';
import {
  decryptWithPrivacyKey,
  encryptWithPrivacyKey,
  getSessionPrivacyKey,
  lockPrivacySession,
  PRIVACY_CONFIG_ID,
  setupPrivacyPin,
  subscribePrivacyLock,
  unlockPrivacyPin,
} from '../utils/privacyCrypto';

const RELATION_GROUPS = [
  'Gia đình',
  'Bạn đại học',
  'CLB / Tình nguyện',
  'Mentor / Thầy cô',
  'Công việc',
  'Khác',
];

export function daysUntilNextBirthday(birthday?: string): number | null {
  if (!birthday) return null;
  const parts = birthday.split('-').map(Number);
  if (parts.length !== 3 || !parts[1] || !parts[2]) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let nextUtc = Date.UTC(now.getFullYear(), parts[1] - 1, parts[2]);
  if (nextUtc < todayUtc) {
    nextUtc = Date.UTC(now.getFullYear() + 1, parts[1] - 1, parts[2]);
  }
  return Math.round((nextUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function daysSinceLastContact(lastContactAt?: string): number | null {
  if (!lastContactAt) return null;
  const parts = lastContactAt.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const lastUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.max(0, Math.round((todayUtc - lastUtc) / (1000 * 60 * 60 * 24)));
}

export function CrmView() {
  const todayKey = getTodayKey();
  const people =
    useLiveQuery(() => db.people.orderBy('updatedAt').reverse().toArray()) ?? [];
  const privacyConfig = useLiveQuery(() =>
    db.vaultConfig.get(PRIVACY_CONFIG_ID)
  );

  const [search, setSearch] = useState('');
  const [relationFilter, setRelationFilter] = useState<string>('all');
  const [privacyKey, setPrivacyKey] = useState<CryptoKey | null>(() =>
    getSessionPrivacyKey()
  );
  const [showPinBox, setShowPinBox] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [decryptedMap, setDecryptedMap] = useState<Record<number, string>>({});

  // Form thêm / sửa người liên hệ
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('Bạn đại học');
  const [birthday, setBirthday] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [lastContactAt, setLastContactAt] = useState(todayKey);
  const [remindEveryDays, setRemindEveryDays] = useState(30);
  const [talkingPoints, setTalkingPoints] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [lockPrivateNote, setLockPrivateNote] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    return subscribePrivacyLock(() => {
      setPrivacyKey(getSessionPrivacyKey());
    });
  }, []);

  // Tự giải mã ghi chú riêng tư của các thẻ CRM khi đã mở khóa PIN
  useEffect(() => {
    let cancelled = false;
    if (!privacyKey) {
      setDecryptedMap({});
      return;
    }

    (async () => {
      const next: Record<number, string> = {};
      for (const p of people) {
        if (p.id && p.isNoteLocked && p.encryptedIv && p.encryptedNotes) {
          try {
            next[p.id] = await decryptWithPrivacyKey(
              privacyKey,
              p.encryptedIv,
              p.encryptedNotes
            );
          } catch {
            next[p.id] = '⚠️ Không thể giải mã (khác mã PIN).';
          }
        }
      }
      if (!cancelled) setDecryptedMap(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [privacyKey, people]);

  const upcomingBirthdays = useMemo(() => {
    return people
      .map((p) => ({ person: p, days: daysUntilNextBirthday(p.birthday) }))
      .filter((x): x is { person: PersonContact; days: number } =>
        x.days !== null && x.days <= 30
      )
      .sort((a, b) => a.days - b.days);
  }, [people]);

  const overdueContacts = useMemo(() => {
    return people
      .filter((p) => {
        if (!p.remindEveryDays || p.remindEveryDays <= 0) return false;
        const since = daysSinceLastContact(p.lastContactAt);
        return since === null || since >= p.remindEveryDays;
      })
      .sort((a, b) => {
        const sa = daysSinceLastContact(a.lastContactAt) ?? 9999;
        const sb = daysSinceLastContact(b.lastContactAt) ?? 9999;
        return sb - sa;
      });
  }, [people]);

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (relationFilter !== 'all' && p.relation !== relationFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.contactInfo || '').toLowerCase().includes(q) ||
        (p.talkingPoints || '').toLowerCase().includes(q)
      );
    });
  }, [people, search, relationFilter]);

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setRelation('Bạn đại học');
    setBirthday('');
    setContactInfo('');
    setLastContactAt(todayKey);
    setRemindEveryDays(30);
    setTalkingPoints('');
    setPrivateNotes('');
    setLockPrivateNote(false);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (p: PersonContact) => {
    setEditingId(p.id ?? null);
    setName(p.name);
    setRelation(p.relation || 'Khác');
    setBirthday(p.birthday || '');
    setContactInfo(p.contactInfo || '');
    setLastContactAt(p.lastContactAt || todayKey);
    setRemindEveryDays(p.remindEveryDays ?? 30);
    setTalkingPoints(p.talkingPoints || '');
    setLockPrivateNote(Boolean(p.isNoteLocked));
    if (p.isNoteLocked) {
      setPrivateNotes(p.id ? decryptedMap[p.id] || '' : '');
    } else {
      setPrivateNotes(p.privateNotes || '');
    }
    setFormError(null);
    setFormOpen(true);
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) return;

    let isNoteLocked = false;
    let encryptedIv: string | undefined;
    let encryptedNotes: string | undefined;
    let plainPrivateNotes = privateNotes.trim();

    if (lockPrivateNote && plainPrivateNotes) {
      if (!privacyKey) {
        setShowPinBox(true);
        setFormError(
          'Hãy nhập (hoặc tạo) mã PIN riêng tư ở hộp phía trên trước khi lưu ghi chú mã hóa E2EE.'
        );
        return;
      }
      const enc = await encryptWithPrivacyKey(privacyKey, plainPrivateNotes);
      isNoteLocked = true;
      encryptedIv = enc.iv;
      encryptedNotes = enc.ciphertext;
      plainPrivateNotes = '';
    }

    const record: Omit<PersonContact, 'id'> = {
      name: name.trim(),
      relation,
      birthday: birthday || undefined,
      contactInfo: contactInfo.trim(),
      lastContactAt: lastContactAt || undefined,
      remindEveryDays: Math.max(0, Number(remindEveryDays) || 0),
      talkingPoints: talkingPoints.trim(),
      privateNotes: plainPrivateNotes,
      isNoteLocked,
      encryptedIv,
      encryptedNotes,
      updatedAt: Date.now(),
    };

    if (editingId !== null) {
      await db.people.update(editingId, record);
    } else {
      await db.people.add(record);
    }
    setFormOpen(false);
  };

  const handleMarkContactedToday = async (p: PersonContact) => {
    if (!p.id) return;
    await db.people.update(p.id, {
      lastContactAt: todayKey,
      updatedAt: Date.now(),
    });
  };

  const handleCreateFollowupTask = async (p: PersonContact) => {
    await db.tasks.add({
      title: `Hỏi thăm / nhắn tin cho ${p.name}`,
      date: todayKey,
      durationMin: 15,
      priority: 'should',
      eisenhower: 'q2',
      status: 'todo',
      estimatedPomos: 1,
      completedPomos: 0,
      note: p.talkingPoints
        ? `Chuyện muốn hỏi: ${p.talkingPoints}`
        : p.contactInfo || '',
      updatedAt: Date.now(),
    });
    alert(`Đã thêm việc "Hỏi thăm / nhắn tin cho ${p.name}" vào Công việc hôm nay!`);
  };

  const handleDeletePerson = async (id?: number) => {
    if (!id) return;
    if (!window.confirm('Xóa người này khỏi danh bạ quan hệ?')) return;
    await db.people.delete(id);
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
      setShowPinBox(false);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Lỗi xác thực PIN');
    }
  };

  const hasLockedNotes = people.some((p) => p.isNoteLocked);

  return (
    <div className="planner-wrapper">
      {/* Header CRM */}
      <section className="planner-section">
        <div className="tasks-top-row">
          <div>
            <h1 className="tasks-page-title">
              <Users size={22} /> Personal CRM &amp; Mối quan hệ
            </h1>
            <p className="muted-hint">
              Nhớ ngày sinh nhật, giữ liên lạc định kỳ với gia đình, bạn bè, mentor và lưu ghi chú mã hóa riêng tư.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {privacyKey ? (
              <button
                type="button"
                className="cal-btn"
                onClick={lockPrivacySession}
              >
                <KeyRound size={14} /> Khóa ghi chú riêng tư
              </button>
            ) : (
              hasLockedNotes && (
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => setShowPinBox((v) => !v)}
                >
                  <Unlock size={14} /> Mở khóa ghi chú E2EE
                </button>
              )
            )}
            <button
              type="button"
              className="btn-next-pill"
              onClick={openCreateForm}
            >
              <Plus size={14} /> Thêm người mới
            </button>
          </div>
        </div>

        {showPinBox && !privacyKey && (
          <form
            className="privacy-pin-card"
            style={{ marginTop: 12 }}
            onSubmit={handlePinSubmit}
          >
            <div className="privacy-pin-head">
              <Lock size={15} color="var(--accent-coral)" />
              <strong>
                {!privacyConfig
                  ? 'Thiết lập mã PIN riêng tư (dùng chung Nhật ký & CRM)'
                  : 'Nhập mã PIN để xem/lưu ghi chú mã hóa E2EE'}
              </strong>
            </div>
            <div className="privacy-pin-row">
              <input
                type="password"
                className="modal-input"
                placeholder="Nhập mã PIN..."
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
              <button
                type="button"
                className="cal-btn"
                onClick={() => setShowPinBox(false)}
              >
                Đóng
              </button>
            </div>
            {pinError && <div className="sim-warn">{pinError}</div>}
          </form>
        )}
      </section>

      {/* Dải nhắc thông minh: Sinh nhật sắp tới & Cần giữ liên lạc */}
      {(upcomingBirthdays.length > 0 || overdueContacts.length > 0) && (
        <section className="crm-alerts-grid">
          <div className="planner-section crm-alert-box">
            <h3>
              <Cake size={16} color="var(--accent-coral)" /> Sinh nhật sắp tới (30 ngày)
            </h3>
            {upcomingBirthdays.length === 0 ? (
              <p className="muted-hint">Không có sinh nhật nào trong 30 ngày tới.</p>
            ) : (
              <div className="crm-alert-list">
                {upcomingBirthdays.map(({ person, days }) => (
                  <div key={`bd-${person.id}`} className="crm-alert-item">
                    <div>
                      <strong>{person.name}</strong>
                      <span className="muted-hint" style={{ fontSize: 11.5, marginLeft: 6 }}>
                        {person.birthday}
                      </span>
                    </div>
                    <span className="countdown-days-pill">
                      {days === 0 ? '🎉 HÔM NAY' : `Còn ${days} ngày`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="planner-section crm-alert-box">
            <h3>
              <PhoneCall size={16} color="#2563eb" /> Cần hỏi thăm giữ liên lạc ({overdueContacts.length})
            </h3>
            {overdueContacts.length === 0 ? (
              <p className="muted-hint">Bạn đang giữ liên lạc rất đều với mọi người!</p>
            ) : (
              <div className="crm-alert-list">
                {overdueContacts.slice(0, 5).map((person) => {
                  const since = daysSinceLastContact(person.lastContactAt);
                  return (
                    <div key={`ov-${person.id}`} className="crm-alert-item">
                      <div>
                        <strong>{person.name}</strong>
                        <span className="muted-hint" style={{ fontSize: 11.5, marginLeft: 6 }}>
                          {since !== null
                            ? `${since} ngày chưa liên lạc`
                            : 'Chưa ghi nhận liên lạc'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="cal-btn"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        onClick={() => void handleMarkContactedToday(person)}
                      >
                        <CheckCircle2 size={12} /> Đã hỏi thăm
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Bộ lọc & Tìm kiếm danh bạ */}
      <section className="planner-section">
        <div className="crm-toolbar">
          <div className="search-box" style={{ flex: 1, minWidth: 220 }}>
            <Search size={14} />
            <input
              type="text"
              placeholder="Tìm tên, liên hệ, chuyện muốn hỏi..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="area-pills-row">
            <button
              type="button"
              className={`area-pill ${relationFilter === 'all' ? 'active' : ''}`}
              onClick={() => setRelationFilter('all')}
            >
              Tất cả ({people.length})
            </button>
            {RELATION_GROUPS.map((rel) => (
              <button
                key={rel}
                type="button"
                className={`area-pill ${relationFilter === rel ? 'active' : ''}`}
                onClick={() => setRelationFilter(rel)}
              >
                {rel}
              </button>
            ))}
          </div>
        </div>

        {filteredPeople.length === 0 ? (
          <div className="muted-hint" style={{ padding: '24px 0', textAlign: 'center' }}>
            Chưa có ai trong mục này. Bấm &quot;+ Thêm người mới&quot; để lưu gia đình, bạn bè, mentor hoặc anh/chị CLB.
          </div>
        ) : (
          <div className="crm-cards-grid">
            {filteredPeople.map((p) => {
              const bdDays = daysUntilNextBirthday(p.birthday);
              const since = daysSinceLastContact(p.lastContactAt);
              const isOverdue =
                Boolean(p.remindEveryDays && p.remindEveryDays > 0) &&
                (since === null || since >= (p.remindEveryDays || 0));

              return (
                <div
                  key={p.id}
                  className={`crm-person-card ${isOverdue ? 'overdue' : ''}`}
                >
                  <div className="crm-card-top">
                    <div className="crm-avatar">
                      {p.name.charAt(0).toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong className="crm-person-name">{p.name}</strong>
                        <span className="habit-cat-badge">{p.relation}</span>
                      </div>
                      {p.contactInfo && (
                        <div className="muted-hint" style={{ fontSize: 12 }}>
                          {p.contactInfo}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 3 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => openEditForm(p)}
                        title="Chỉnh sửa"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn delete-btn"
                        onClick={() => void handleDeletePerson(p.id)}
                        title="Xóa"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="crm-meta-tags">
                    {p.birthday && (
                      <span className="crm-meta-pill">
                        <Cake size={11} /> {p.birthday}
                        {bdDays !== null && bdDays <= 30
                          ? ` (${bdDays === 0 ? 'Hôm nay!' : `còn ${bdDays}n`})`
                          : ''}
                      </span>
                    )}
                    <span className="crm-meta-pill">
                      <PhoneCall size={11} />{' '}
                      {since !== null
                        ? since === 0
                          ? 'Vừa liên lạc hôm nay'
                          : `${since} ngày trước`
                        : 'Chưa ghi nhận'}
                      {p.remindEveryDays ? ` · Nhắc mỗi ${p.remindEveryDays}n` : ''}
                    </span>
                  </div>

                  {p.talkingPoints && (
                    <div className="crm-talking-box">
                      <div className="crm-box-label">
                        <MessageSquare size={11} /> Chuyện muốn hỏi lần tới
                      </div>
                      <p>{p.talkingPoints}</p>
                    </div>
                  )}

                  {(p.privateNotes || p.isNoteLocked) && (
                    <div className="crm-private-box">
                      <div className="crm-box-label">
                        <Lock size={11} /> Ghi chú riêng tư
                      </div>
                      {p.isNoteLocked ? (
                        privacyKey ? (
                          <p>{p.id ? decryptedMap[p.id] || '...' : ''}</p>
                        ) : (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => setShowPinBox(true)}
                          >
                            🔒 Đã mã hóa E2EE — Bấm để nhập PIN xem
                          </button>
                        )
                      ) : (
                        <p>{p.privateNotes}</p>
                      )}
                    </div>
                  )}

                  <div className="crm-card-footer">
                    <button
                      type="button"
                      className="cal-btn"
                      onClick={() => void handleMarkContactedToday(p)}
                    >
                      <CheckCircle2 size={13} /> Đã liên lạc hôm nay
                    </button>
                    <button
                      type="button"
                      className="cal-btn"
                      onClick={() => void handleCreateFollowupTask(p)}
                      title="Tạo 1 việc nhắc hỏi thăm vào Công việc hôm nay"
                    >
                      <CalendarPlus size={13} /> Nhắc việc
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal thêm / sửa người liên hệ */}
      {formOpen && (
        <div className="modal-backdrop" onClick={() => setFormOpen(false)}>
          <form
            className="event-modal notion-modal"
            style={{ width: 520 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSavePerson}
          >
            <div className="modal-header">
              <span>{editingId !== null ? 'Cập nhật liên hệ' : 'Thêm người mới vào CRM'}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setFormOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="qc-grid-2">
              <label className="qc-field">
                <span>Họ tên / Tên gọi *</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Bà nội, Chị Huyền..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                  required
                />
              </label>

              <label className="qc-field">
                <span>Nhóm quan hệ</span>
                <select
                  className="modal-input"
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                >
                  {RELATION_GROUPS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="qc-grid-3">
              <label className="qc-field">
                <span>Sinh nhật</span>
                <input
                  type="date"
                  className="modal-input"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                />
              </label>

              <label className="qc-field">
                <span>Liên lạc gần nhất</span>
                <input
                  type="date"
                  className="modal-input"
                  value={lastContactAt}
                  onChange={(e) => setLastContactAt(e.target.value)}
                />
              </label>

              <label className="qc-field">
                <span>Chu kỳ nhắc (ngày)</span>
                <select
                  className="modal-input"
                  value={remindEveryDays}
                  onChange={(e) => setRemindEveryDays(Number(e.target.value))}
                >
                  <option value={0}>Không nhắc</option>
                  <option value={7}>Mỗi 7 ngày</option>
                  <option value={14}>Mỗi 2 tuần</option>
                  <option value={30}>Mỗi tháng (30n)</option>
                  <option value={60}>Mỗi 2 tháng</option>
                  <option value={90}>Mỗi quý (90n)</option>
                </select>
              </label>
            </div>

            <label className="qc-field">
              <span>Thông tin liên hệ (SĐT, Zalo, Facebook, Email...)</span>
              <input
                type="text"
                className="modal-input"
                placeholder="SĐT / link Facebook / ghi chú nơi gặp..."
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
              />
            </label>

            <label className="qc-field">
              <span>Chuyện muốn hỏi / cập nhật lần gặp tới</span>
              <textarea
                className="notion-note-input"
                rows={2}
                placeholder="vd: Hỏi thăm sức khỏe, hỏi tiến độ dự án, rủ đi chơi bóng rổ..."
                value={talkingPoints}
                onChange={(e) => setTalkingPoints(e.target.value)}
              />
            </label>

            <div className="qc-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Ghi chú riêng tư (sở thích, quà tặng, chuyện cá nhân...)</span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: 'var(--text)' }}>
                  <input
                    type="checkbox"
                    checked={lockPrivateNote}
                    onChange={(e) => setLockPrivateNote(e.target.checked)}
                  />
                  <Lock size={12} /> Mã hóa E2EE bằng PIN
                </label>
              </div>
              <textarea
                className="notion-note-input"
                rows={3}
                placeholder="Nội dung nhạy cảm sẽ được mã hóa AES-GCM nếu bạn tick ô E2EE..."
                value={privateNotes}
                onChange={(e) => setPrivateNotes(e.target.value)}
              />
            </div>

            {formError && <div className="sim-warn">{formError}</div>}

            <div className="modal-actions">
              <button
                type="button"
                className="cal-btn"
                onClick={() => setFormOpen(false)}
              >
                Hủy
              </button>
              <button type="submit" className="cal-btn primary">
                {editingId !== null ? 'Lưu thay đổi' : 'Thêm vào CRM'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
