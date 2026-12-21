// src/components/ProfileIdentityTab.tsx
import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Edit3,
  Check,
  Copy,
  X,
  Plus,
  Trash2,
  Star,
  GraduationCap,
  BookOpen,
  IdCard,
  Cake,
  MapPin,
  Home,
  ExternalLink,
  Compass,
  Heart,
  Wrench,
  Sparkles,
  Link2,
} from 'lucide-react';
import {
  db,
  DEFAULT_RULE_CATEGORIES,
  type PersonalRule,
  type ProfileLink,
  type UserProfile,
} from '../db';

function createEmptyProfile(): UserProfile {
  const savedName =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('local_notion_display_name') || ''
      : '';
  return {
    id: 'main',
    fullName: '',
    nickname: savedName || 'Bạn',
    avatarEmoji: '',
    avatarUrl: '',
    motto: '',
    bio: '',
    school: '',
    major: '',
    className: '',
    studentId: '',
    birthday: '',
    hometown: '',
    location: '',
    links: [],
    nowItems: [],
    hobbies: [],
    rechargeWays: [],
    skills: [],
    rules: [],
    customRuleCategories: [],
    updatedAt: Date.now(),
  };
}

const STARTER_RULES: Array<Omit<PersonalRule, 'id' | 'createdAt'>> = [
  {
    category: 'life',
    text: 'Ưu tiên làm xong 3 việc quan trọng nhất (MUST) trước khi mở mạng xã hội.',
    reason: 'Giữ đầu óc tỉnh táo vào đầu ngày và tránh cảm giác bận nhưng không hiệu quả.',
    pinned: true,
  },
  {
    category: 'study',
    text: 'Khi bí bài quá 25 phút, viết rõ mình đang tắc ở bước nào rồi mới tra tài liệu hoặc hỏi.',
    reason: 'Giúp hiểu bản chất vấn đề thay vì chép lời giải thụ động.',
    pinned: true,
  },
  {
    category: 'health',
    text: 'Ngủ đủ tối thiểu 7 tiếng và dành ít nhất 20 phút vận động mỗi ngày.',
    reason: 'Năng lượng ổn định quyết định chất lượng toàn bộ các phiên Deep Work.',
    pinned: false,
  },
  {
    category: 'anti',
    text: 'Không vừa học vừa để điện thoại bật thông báo ngay trước mặt.',
    reason: 'Mỗi lần phân tâm mất nhiều phút để quay lại trạng thái tập trung sâu.',
    pinned: false,
  },
];

export function getRuleCategoryMeta(
  categoryId: string
): { id: string; label: string; icon: string; color: string } {
  const found = DEFAULT_RULE_CATEGORIES.find((c) => c.id === categoryId);
  if (found) return found;
  return {
    id: categoryId,
    label: categoryId,
    icon: '📌',
    color: '#635336',
  };
}

export function ProfileIdentityTab() {
  const storedProfile = useLiveQuery(() => db.userProfile.get('main'));
  const profile: UserProfile = useMemo(
    () => ({
      ...createEmptyProfile(),
      ...(storedProfile || {}),
      links: Array.isArray(storedProfile?.links) ? storedProfile.links : [],
      nowItems: Array.isArray(storedProfile?.nowItems) ? storedProfile.nowItems : [],
      hobbies: Array.isArray(storedProfile?.hobbies) ? storedProfile.hobbies : [],
      rechargeWays: Array.isArray(storedProfile?.rechargeWays)
        ? storedProfile.rechargeWays
        : [],
      skills: Array.isArray(storedProfile?.skills) ? storedProfile.skills : [],
      rules: Array.isArray(storedProfile?.rules) ? storedProfile.rules : [],
      customRuleCategories: Array.isArray(storedProfile?.customRuleCategories)
        ? storedProfile.customRuleCategories
        : [],
    }),
    [storedProfile]
  );

  // Chế độ chỉnh sửa Thẻ Danh tính
  const [editingHero, setEditingHero] = useState(false);
  const [draft, setDraft] = useState<UserProfile>(() => createEmptyProfile());
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [copiedBio, setCopiedBio] = useState(false);

  // Ô thêm nhanh cho các thẻ Bento (không cần bật chế độ sửa)
  const [nowInput, setNowInput] = useState('');
  const [hobbyInput, setHobbyInput] = useState('');
  const [rechargeInput, setRechargeInput] = useState('');
  const [skillInput, setSkillInput] = useState('');

  // State cho Bộ Quy tắc cá nhân
  const [ruleFilter, setRuleFilter] = useState<string>('all');
  const [ruleCategory, setRuleCategory] = useState<string>('life');
  const [ruleText, setRuleText] = useState('');
  const [ruleReason, setRuleReason] = useState('');
  const [rulePinned, setRulePinned] = useState(false);
  const [addingCustomCat, setAddingCustomCat] = useState(false);
  const [customCatInput, setCustomCatInput] = useState('');

  // Sửa trực tiếp 1 quy tắc
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editRuleText, setEditRuleText] = useState('');
  const [editRuleReason, setEditRuleReason] = useState('');
  const [editRuleCategory, setEditRuleCategory] = useState('life');

  const persistProfile = async (next: UserProfile) => {
    await db.userProfile.put({
      ...next,
      id: 'main',
      updatedAt: Date.now(),
    });
  };

  const openHeroEditor = () => {
    setDraft(profile);
    setLinkLabel('');
    setLinkUrl('');
    setEditingHero(true);
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    let nextLinks = draft.links;
    if (linkLabel.trim() && linkUrl.trim()) {
      const normalizedUrl = /^https?:\/\/|^mailto:/i.test(linkUrl.trim())
        ? linkUrl.trim()
        : `https://${linkUrl.trim()}`;
      nextLinks = [
        ...nextLinks,
        {
          id: `lnk-${Date.now()}`,
          label: linkLabel.trim(),
          url: normalizedUrl,
        },
      ];
    }

    const updated: UserProfile = {
      ...profile,
      fullName: draft.fullName.trim(),
      nickname: draft.nickname.trim() || draft.fullName.trim() || 'Bạn',
      avatarEmoji: draft.avatarEmoji.trim(),
      avatarUrl: draft.avatarUrl?.trim() || '',
      motto: draft.motto.trim(),
      bio: draft.bio.trim(),
      school: draft.school.trim(),
      major: draft.major.trim(),
      className: draft.className.trim(),
      studentId: draft.studentId.trim(),
      birthday: draft.birthday.trim(),
      hometown: draft.hometown.trim(),
      location: draft.location.trim(),
      links: nextLinks,
      updatedAt: Date.now(),
    };

    await persistProfile(updated);

    // Đồng bộ tên hiển thị ra Trang chủ & Sidebar
    if (updated.nickname) {
      localStorage.setItem('local_notion_display_name', updated.nickname);
      window.dispatchEvent(new Event('local-notion-name-updated'));
    }

    setEditingHero(false);
  };

  const addDraftLink = () => {
    if (!linkLabel.trim() || !linkUrl.trim()) return;
    const raw = linkUrl.trim();
    const url = /^https?:\/\/|^mailto:/i.test(raw) ? raw : `https://${raw}`;
    const nextLink: ProfileLink = {
      id: `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: linkLabel.trim(),
      url,
    };
    setDraft((prev) => ({ ...prev, links: [...prev.links, nextLink] }));
    setLinkLabel('');
    setLinkUrl('');
  };

  const removeDraftLink = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      links: prev.links.filter((l) => l.id !== id),
    }));
  };

  const handleCopyBio = async () => {
    const lines: string[] = [];
    const display = profile.fullName || profile.nickname;
    if (display) lines.push(`Xin chào, mình là ${display}.`);
    const eduParts = [
      profile.major ? `ngành ${profile.major}` : '',
      profile.className ? `(${profile.className})` : '',
      profile.school ? `tại ${profile.school}` : '',
    ].filter(Boolean);
    if (eduParts.length > 0) {
      lines.push(`Hiện đang học ${eduParts.join(' ')}.`);
    }
    if (profile.bio) lines.push(profile.bio);
    if (profile.skills.length > 0) {
      lines.push(`Kỹ năng & Công cụ: ${profile.skills.join(', ')}.`);
    }
    if (profile.hobbies.length > 0) {
      lines.push(`Sở thích: ${profile.hobbies.join(', ')}.`);
    }
    const text =
      lines.join('\n') ||
      'Chưa có thông tin giới thiệu. Bấm "Chỉnh sửa" để điền hồ sơ của bạn.';
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBio(true);
      window.setTimeout(() => setCopiedBio(false), 1800);
    } catch {
      alert(text);
    }
  };

  // Helpers cho mảng Bento (Now, Sở thích, Xả stress, Kỹ năng)
  const addStringItem = async (
    field: 'nowItems' | 'hobbies' | 'rechargeWays' | 'skills',
    value: string,
    clearFn: () => void
  ) => {
    const clean = value.trim();
    if (!clean) return;
    const current = profile[field];
    if (!current.includes(clean)) {
      await persistProfile({
        ...profile,
        [field]: [...current, clean],
      });
    }
    clearFn();
  };

  const removeStringItem = async (
    field: 'nowItems' | 'hobbies' | 'rechargeWays' | 'skills',
    idx: number
  ) => {
    await persistProfile({
      ...profile,
      [field]: profile[field].filter((_, i) => i !== idx),
    });
  };

  // Helpers cho Bộ Quy tắc cá nhân
  const allCategories = useMemo(() => {
    const customs = profile.customRuleCategories.map((name) => ({
      id: name,
      label: name,
      icon: '📌',
      color: '#635336',
    }));
    return [...DEFAULT_RULE_CATEGORIES, ...customs];
  }, [profile.customRuleCategories]);

  const handleAddCustomCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customCatInput.trim();
    if (!clean) return;
    const exists = allCategories.some(
      (c) => c.label.toLowerCase() === clean.toLowerCase() || c.id === clean
    );
    if (!exists) {
      await persistProfile({
        ...profile,
        customRuleCategories: [...profile.customRuleCategories, clean],
      });
    }
    setRuleCategory(clean);
    setRuleFilter(clean);
    setCustomCatInput('');
    setAddingCustomCat(false);
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ruleText.trim();
    if (!clean) return;
    const newRule: PersonalRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: ruleCategory || 'life',
      text: clean,
      reason: ruleReason.trim() || undefined,
      pinned: rulePinned,
      createdAt: Date.now(),
    };
    await persistProfile({
      ...profile,
      rules: [newRule, ...profile.rules],
    });
    setRuleText('');
    setRuleReason('');
    setRulePinned(false);
  };

  const handleLoadStarterRules = async () => {
    const now = Date.now();
    const seeded: PersonalRule[] = STARTER_RULES.map((r, idx) => ({
      ...r,
      id: `rule-seed-${now}-${idx}`,
      createdAt: now - idx,
    }));
    await persistProfile({
      ...profile,
      rules: [...seeded, ...profile.rules],
    });
  };

  const handleToggleRulePin = async (ruleId: string) => {
    await persistProfile({
      ...profile,
      rules: profile.rules.map((r) =>
        r.id === ruleId ? { ...r, pinned: !r.pinned } : r
      ),
    });
  };

  const handleDeleteRule = async (ruleId: string) => {
    await persistProfile({
      ...profile,
      rules: profile.rules.filter((r) => r.id !== ruleId),
    });
  };

  const startEditRule = (rule: PersonalRule) => {
    setEditingRuleId(rule.id);
    setEditRuleText(rule.text);
    setEditRuleReason(rule.reason || '');
    setEditRuleCategory(rule.category);
  };

  const saveEditedRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRuleId || !editRuleText.trim()) return;
    await persistProfile({
      ...profile,
      rules: profile.rules.map((r) =>
        r.id === editingRuleId
          ? {
              ...r,
              text: editRuleText.trim(),
              reason: editRuleReason.trim() || undefined,
              category: editRuleCategory,
            }
          : r
      ),
    });
    setEditingRuleId(null);
  };

  const filteredRules = useMemo(() => {
    const list = profile.rules.filter((r) => {
      if (ruleFilter === 'all') return true;
      if (ruleFilter === 'pinned') return Boolean(r.pinned);
      return r.category === ruleFilter;
    });
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [profile.rules, ruleFilter]);

  const pinnedCount = useMemo(
    () => profile.rules.filter((r) => r.pinned).length,
    [profile.rules]
  );

  const infoItems = [
    { icon: <GraduationCap size={14} />, label: 'Trường học', value: profile.school },
    { icon: <BookOpen size={14} />, label: 'Ngành học', value: profile.major },
    { icon: <IdCard size={14} />, label: 'Lớp / Khóa', value: profile.className },
    { icon: <IdCard size={14} />, label: 'Mã sinh viên', value: profile.studentId },
    { icon: <Cake size={14} />, label: 'Ngày sinh', value: profile.birthday },
    { icon: <Home size={14} />, label: 'Quê quán', value: profile.hometown },
    { icon: <MapPin size={14} />, label: 'Đang ở', value: profile.location },
  ].filter((item) => Boolean(item.value));

  const primaryTitle = profile.fullName || profile.nickname || 'Hồ sơ của bạn';
  const avatarFallback = (profile.nickname || profile.fullName || 'B')
    .charAt(0)
    .toUpperCase();

  return (
    <div className="profile-identity-wrap">
      {/* ==================== KHỐI 1: THẺ DANH TÍNH (IDENTITY HERO) ==================== */}
      <section className="planner-section identity-hero-card">
        {!editingHero ? (
          <>
            <div className="identity-hero-top">
              <div className="identity-avatar-box">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={primaryTitle}
                    className="identity-avatar-img"
                  />
                ) : (
                  <span className="identity-avatar-fallback">
                    {profile.avatarEmoji || avatarFallback}
                  </span>
                )}
              </div>

              <div className="identity-hero-main">
                <div className="identity-name-row">
                  <h2>{primaryTitle}</h2>
                  {profile.fullName &&
                    profile.nickname &&
                    profile.nickname !== profile.fullName && (
                      <span className="identity-nick-badge">
                        @{profile.nickname}
                      </span>
                    )}
                </div>

                {profile.motto ? (
                  <p className="identity-motto">“{profile.motto}”</p>
                ) : (
                  <p className="muted-hint" style={{ fontSize: 13 }}>
                    Chưa thêm châm ngôn sống — bấm Chỉnh sửa để cá nhân hóa trang hồ sơ của bạn.
                  </p>
                )}

                {profile.bio && <p className="identity-bio">{profile.bio}</p>}
              </div>

              <div className="identity-hero-actions">
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => void handleCopyBio()}
                  title="Copy đoạn giới thiệu bản thân ghép sẵn từ hồ sơ"
                >
                  {copiedBio ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedBio ? 'Đã copy' : 'Copy Bio'}</span>
                </button>
                <button
                  type="button"
                  className="btn-next-pill"
                  onClick={openHeroEditor}
                >
                  <Edit3 size={14} /> Chỉnh sửa
                </button>
              </div>
            </div>

            {infoItems.length > 0 ? (
              <div className="identity-meta-grid">
                {infoItems.map((item) => (
                  <div key={item.label} className="identity-meta-item">
                    <span className="identity-meta-label">
                      {item.icon} {item.label}
                    </span>
                    <strong className="identity-meta-val">{item.value}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="identity-empty-prompt">
                <span>
                  Bấm <strong>Chỉnh sửa</strong> để điền trường học, ngành học, lớp, mã sinh viên, ngày sinh, quê quán và các liên kết cá nhân.
                </span>
              </div>
            )}

            {profile.links.length > 0 && (
              <div className="identity-links-row">
                {profile.links.map((lnk) => (
                  <a
                    key={lnk.id}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="identity-link-pill"
                  >
                    <Link2 size={12} />
                    <span>{lnk.label}</span>
                    <ExternalLink size={11} />
                  </a>
                ))}
              </div>
            )}
          </>
        ) : (
          <form className="identity-edit-form" onSubmit={handleSaveHero}>
            <div className="section-header-row" style={{ marginBottom: 4 }}>
              <h3>Chỉnh sửa thông tin giới thiệu</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingHero(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="identity-form-grid">
              <label className="qc-field">
                <span>Họ và tên</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Nguyễn Văn A"
                  value={draft.fullName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, fullName: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Tên gọi hiển thị (đồng bộ lời chào)</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Tên thân mật / Biệt danh"
                  value={draft.nickname}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, nickname: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Avatar Emoji (tùy chọn)</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: 🦝, 💻, 🚀"
                  value={draft.avatarEmoji}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, avatarEmoji: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Trường học / Đơn vị</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Đại học Công nghệ - ĐHQGHN (UET)"
                  value={draft.school}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, school: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Ngành học / Chuyên môn</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Mạng máy tính & Truyền thông dữ liệu"
                  value={draft.major}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, major: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Lớp / Khóa</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: K70I-CN1"
                  value={draft.className}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, className: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Mã sinh viên</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: 2502xxxx"
                  value={draft.studentId}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, studentId: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Ngày sinh</span>
                <input
                  type="date"
                  className="modal-input"
                  value={draft.birthday}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, birthday: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Quê quán</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Thanh Hóa"
                  value={draft.hometown}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, hometown: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Nơi ở hiện tại</span>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="vd: Cầu Giấy, Hà Nội"
                  value={draft.location}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, location: e.target.value }))
                  }
                />
              </label>

              <label className="qc-field">
                <span>Link ảnh đại diện (tùy chọn)</span>
                <input
                  type="url"
                  className="modal-input"
                  placeholder="https://..."
                  value={draft.avatarUrl || ''}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, avatarUrl: e.target.value }))
                  }
                />
              </label>
            </div>

            <label className="qc-field">
              <span>Châm ngôn sống (Motto)</span>
              <input
                type="text"
                className="modal-input"
                placeholder="Một câu ngắn nhắc nhở bản thân mỗi ngày..."
                value={draft.motto}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, motto: e.target.value }))
                }
              />
            </label>

            <label className="qc-field">
              <span>Đoạn giới thiệu ngắn (Bio)</span>
              <textarea
                className="notion-note-input"
                rows={3}
                placeholder="Giới thiệu vài dòng về bản thân, định hướng học tập, lĩnh vực quan tâm..."
                value={draft.bio}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, bio: e.target.value }))
                }
              />
            </label>

            {/* Quản lý các liên kết cá nhân */}
            <div className="qc-field">
              <span>Liên kết cá nhân (GitHub, Facebook, Email, Portfolio...)</span>
              {draft.links.length > 0 && (
                <div className="identity-links-row" style={{ marginBottom: 6 }}>
                  {draft.links.map((l) => (
                    <span key={l.id} className="identity-link-pill editable">
                      <span>{l.label}</span>
                      <button
                        type="button"
                        onClick={() => removeDraftLink(l.id)}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="identity-link-add-row">
                <input
                  type="text"
                  className="modal-input"
                  placeholder="Tên (vd: GitHub)"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                />
                <input
                  type="text"
                  className="modal-input"
                  placeholder="Link (vd: github.com/...)"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDraftLink();
                    }
                  }}
                />
                <button
                  type="button"
                  className="cal-btn"
                  onClick={addDraftLink}
                >
                  <Plus size={13} /> Thêm link
                </button>
              </div>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="cal-btn"
                onClick={() => setEditingHero(false)}
              >
                Hủy
              </button>
              <button type="submit" className="btn-next-pill">
                <Check size={14} /> Lưu hồ sơ
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ==================== KHỐI 2: LƯỚI BENTO (/NOW · SỞ THÍCH · KỸ NĂNG) ==================== */}
      <section className="identity-bento-grid">
        {/* Thẻ 1: Hiện tại (/now) */}
        <div className="planner-section bento-card">
          <div className="bento-card-head">
            <h3>
              <Compass size={16} color="#e46548" /> Hiện tại (/now)
            </h3>
            <span className="muted-hint" style={{ fontSize: 11.5 }}>
              Trọng tâm lúc này
            </span>
          </div>

          <ul className="bento-now-list">
            {profile.nowItems.length === 0 ? (
              <li className="muted-hint" style={{ fontSize: 12.5, listStyle: 'none' }}>
                Ghi 3–4 điều bạn đang tập trung trong tháng/học kỳ này (môn học, dự án, kỳ thi...).
              </li>
            ) : (
              profile.nowItems.map((item, idx) => (
                <li key={`now-${idx}`} className="bento-now-item">
                  <span>{item}</span>
                  <button
                    type="button"
                    className="todo-del-btn"
                    onClick={() => void removeStringItem('nowItems', idx)}
                    title="Xóa"
                  >
                    <X size={12} />
                  </button>
                </li>
              ))
            )}
          </ul>

          <form
            className="bento-inline-add"
            onSubmit={(e) => {
              e.preventDefault();
              void addStringItem('nowItems', nowInput, () => setNowInput(''));
            }}
          >
            <input
              type="text"
              className="todo-add-input"
              placeholder="+ Đang làm / học gì (Enter)..."
              value={nowInput}
              onChange={(e) => setNowInput(e.target.value)}
            />
            <button type="submit" className="cal-btn todo-add-btn">
              <Plus size={12} />
            </button>
          </form>
        </div>

        {/* Thẻ 2: Sở thích & Nạp năng lượng */}
        <div className="planner-section bento-card">
          <div className="bento-card-head">
            <h3>
              <Heart size={16} color="#db2777" /> Sở thích &amp; Xả stress
            </h3>
          </div>

          <div className="bento-sub-group">
            <span className="bento-sub-label">Sở thích</span>
            <div className="bento-chips-wrap">
              {profile.hobbies.map((h, idx) => (
                <span key={`hb-${idx}`} className="bento-chip hobby">
                  {h}
                  <button
                    type="button"
                    onClick={() => void removeStringItem('hobbies', idx)}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
            <form
              className="bento-inline-add"
              onSubmit={(e) => {
                e.preventDefault();
                void addStringItem('hobbies', hobbyInput, () => setHobbyInput(''));
              }}
            >
              <input
                type="text"
                className="todo-add-input"
                placeholder="+ Thêm sở thích (vd: Bóng rổ, Đọc sách)..."
                value={hobbyInput}
                onChange={(e) => setHobbyInput(e.target.value)}
              />
              <button type="submit" className="cal-btn todo-add-btn">
                <Plus size={12} />
              </button>
            </form>
          </div>

          <div className="bento-sub-group" style={{ marginTop: 10 }}>
            <span className="bento-sub-label">Cách nạp năng lượng / xả stress</span>
            <div className="bento-chips-wrap">
              {profile.rechargeWays.map((r, idx) => (
                <span key={`rc-${idx}`} className="bento-chip recharge">
                  {r}
                  <button
                    type="button"
                    onClick={() => void removeStringItem('rechargeWays', idx)}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
            <form
              className="bento-inline-add"
              onSubmit={(e) => {
                e.preventDefault();
                void addStringItem('rechargeWays', rechargeInput, () =>
                  setRechargeInput('')
                );
              }}
            >
              <input
                type="text"
                className="todo-add-input"
                placeholder="+ Đi dạo, nghe nhạc, ngủ trưa 20p..."
                value={rechargeInput}
                onChange={(e) => setRechargeInput(e.target.value)}
              />
              <button type="submit" className="cal-btn todo-add-btn">
                <Plus size={12} />
              </button>
            </form>
          </div>
        </div>

        {/* Thẻ 3: Kỹ năng & Công cụ */}
        <div className="planner-section bento-card">
          <div className="bento-card-head">
            <h3>
              <Wrench size={16} color="#2563eb" /> Kỹ năng &amp; Công cụ
            </h3>
            <span className="muted-hint" style={{ fontSize: 11.5 }}>
              {profile.skills.length} mục
            </span>
          </div>

          <div className="bento-chips-wrap" style={{ flex: 1, alignContent: 'flex-start' }}>
            {profile.skills.length === 0 ? (
              <p className="muted-hint" style={{ fontSize: 12.5 }}>
                Thêm ngôn ngữ lập trình, ngoại ngữ, kỹ năng mềm hoặc công cụ bạn thành thạo.
              </p>
            ) : (
              profile.skills.map((s, idx) => (
                <span key={`sk-${idx}`} className="bento-chip skill">
                  {s}
                  <button
                    type="button"
                    onClick={() => void removeStringItem('skills', idx)}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))
            )}
          </div>

          <form
            className="bento-inline-add"
            onSubmit={(e) => {
              e.preventDefault();
              void addStringItem('skills', skillInput, () => setSkillInput(''));
            }}
          >
            <input
              type="text"
              className="todo-add-input"
              placeholder="+ Thêm kỹ năng (vd: Python, C++, Linux, IELTS)..."
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
            />
            <button type="submit" className="cal-btn todo-add-btn">
              <Plus size={12} />
            </button>
          </form>
        </div>
      </section>

      {/* ==================== KHỐI 3: BỘ QUY TẮC CÁ NHÂN (PERSONAL OS) ==================== */}
      <section className="planner-section rules-os-section">
        <div className="section-header-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>
              <Sparkles size={18} color="var(--accent-coral)" /> Bộ Quy tắc sống &amp; Quy tắc học tập
            </h2>
            <p className="muted-hint" style={{ fontSize: 12.5, marginTop: 2 }}>
              Bấm ngôi sao <strong>★</strong> trên các quy tắc cốt lõi để tự động hiện nhắc trên <strong>Trang chủ</strong> mỗi ngày.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {profile.rules.length === 0 && (
              <button
                type="button"
                className="cal-btn"
                onClick={() => void handleLoadStarterRules()}
              >
                <Sparkles size={13} /> Nạp 4 quy tắc mẫu
              </button>
            )}
            <button
              type="button"
              className="cal-btn"
              onClick={() => setAddingCustomCat((v) => !v)}
            >
              {addingCustomCat ? <X size={13} /> : <Plus size={13} />}
              <span>{addingCustomCat ? 'Đóng' : 'Nhóm mới'}</span>
            </button>
          </div>
        </div>

        {addingCustomCat && (
          <form className="inline-add-form" onSubmit={handleAddCustomCategory}>
            <input
              type="text"
              className="modal-input"
              placeholder="Tên nhóm quy tắc mới (vd: Tài chính, Giao tiếp, Code)..."
              value={customCatInput}
              onChange={(e) => setCustomCatInput(e.target.value)}
              autoFocus
            />
            <button type="submit" className="cal-btn primary">
              Tạo nhóm
            </button>
          </form>
        )}

        {/* Bộ lọc theo nhóm quy tắc */}
        <div className="area-pills-row" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`area-pill ${ruleFilter === 'all' ? 'active' : ''}`}
            onClick={() => setRuleFilter('all')}
          >
            Tất cả ({profile.rules.length})
          </button>
          <button
            type="button"
            className={`area-pill ${ruleFilter === 'pinned' ? 'active' : ''}`}
            onClick={() => setRuleFilter('pinned')}
          >
            ★ Đã ghim ({pinnedCount})
          </button>
          {allCategories.map((cat) => {
            const cnt = profile.rules.filter((r) => r.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                className={`area-pill ${ruleFilter === cat.id ? 'active' : ''}`}
                style={{
                  borderColor: ruleFilter === cat.id ? cat.color : undefined,
                }}
                onClick={() => setRuleFilter(cat.id)}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
                <span className="area-pill-meta">({cnt})</span>
              </button>
            );
          })}
        </div>

        {/* Form thêm quy tắc mới */}
        <form className="rule-add-card" onSubmit={handleAddRule}>
          <div className="rule-add-top">
            <select
              className="modal-input rule-cat-select"
              value={ruleCategory}
              onChange={(e) => setRuleCategory(e.target.value)}
            >
              {allCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              className="modal-input"
              style={{ flex: 1 }}
              placeholder="Viết nguyên tắc của bạn (vd: Luôn tổng hợp lại kiến thức bằng ngôn ngữ của mình sau mỗi buổi học)..."
              value={ruleText}
              onChange={(e) => setRuleText(e.target.value)}
            />
          </div>

          <div className="rule-add-bottom">
            <input
              type="text"
              className="modal-input"
              style={{ flex: 1 }}
              placeholder="Lý do / Ghi chú ngắn để tự nhắc mình tại sao quy tắc này quan trọng (tùy chọn)..."
              value={ruleReason}
              onChange={(e) => setRuleReason(e.target.value)}
            />
            <label className="rule-pin-checkbox">
              <input
                type="checkbox"
                checked={rulePinned}
                onChange={(e) => setRulePinned(e.target.checked)}
              />
              <Star size={13} /> Ghim ra Trang chủ
            </label>
            <button type="submit" className="btn-next-pill">
              <Plus size={14} /> Thêm quy tắc
            </button>
          </div>
        </form>

        {/* Danh sách các thẻ quy tắc */}
        {filteredRules.length === 0 ? (
          <p className="muted-hint" style={{ padding: '14px 4px', fontSize: 13 }}>
            Chưa có quy tắc nào trong nhóm này. Hãy viết quy tắc đầu tiên hoặc bấm &quot;Nạp 4 quy tắc mẫu&quot; để tham khảo.
          </p>
        ) : (
          <div className="rules-cards-grid">
            {filteredRules.map((rule) => {
              const cat = getRuleCategoryMeta(rule.category);
              const isEditing = editingRuleId === rule.id;

              if (isEditing) {
                return (
                  <form
                    key={rule.id}
                    className="rule-card editing"
                    style={{ borderLeftColor: cat.color }}
                    onSubmit={saveEditedRule}
                  >
                    <select
                      className="modal-input"
                      value={editRuleCategory}
                      onChange={(e) => setEditRuleCategory(e.target.value)}
                    >
                      {allCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.icon} {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="modal-input"
                      value={editRuleText}
                      onChange={(e) => setEditRuleText(e.target.value)}
                      autoFocus
                      required
                    />
                    <input
                      type="text"
                      className="modal-input"
                      placeholder="Lý do / Ghi chú..."
                      value={editRuleReason}
                      onChange={(e) => setEditRuleReason(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="cal-btn"
                        onClick={() => setEditingRuleId(null)}
                      >
                        Hủy
                      </button>
                      <button type="submit" className="cal-btn primary">
                        Lưu
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={rule.id}
                  className={`rule-card ${rule.pinned ? 'is-pinned' : ''}`}
                  style={{ borderLeftColor: cat.color }}
                >
                  <div className="rule-card-top">
                    <span
                      className="rule-cat-badge"
                      style={{ color: cat.color }}
                    >
                      {cat.icon} {cat.label}
                    </span>
                    <div className="rule-card-actions">
                      <button
                        type="button"
                        className={`icon-btn rule-star-btn ${
                          rule.pinned ? 'pinned' : ''
                        }`}
                        onClick={() => void handleToggleRulePin(rule.id)}
                        title={
                          rule.pinned
                            ? 'Bỏ ghim khỏi Trang chủ'
                            : 'Ghim hiển thị trên Trang chủ'
                        }
                      >
                        <Star
                          size={14}
                          fill={rule.pinned ? 'currentColor' : 'none'}
                        />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => startEditRule(rule)}
                        title="Sửa quy tắc"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn delete-btn"
                        onClick={() => void handleDeleteRule(rule.id)}
                        title="Xóa quy tắc"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <p className="rule-card-text">{rule.text}</p>
                  {rule.reason && (
                    <p className="rule-card-reason">↳ {rule.reason}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
