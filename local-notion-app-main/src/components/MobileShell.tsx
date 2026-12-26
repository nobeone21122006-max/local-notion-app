// src/components/MobileShell.tsx
import React, { useMemo, useState } from 'react';
import {
  Home,
  CheckSquare,
  Plus,
  CalendarDays,
  Menu,
  Search,
  Moon,
  Sun,
  Settings,
  BookHeart,
  Target,
  Users,
  Palette,
  BarChart3,
  UserCheck,
  BookOpen,
  Timer,
  Pin,
  FileText,
  X,
  ArrowLeft,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  ENTITY_TYPE_META,
  extractTextFromPage,
  type EntityType,
  type Page,
  type PersonContact,
  type TaskItem,
} from '../db';
import type { SyncState } from '../utils/firebaseSync';

export type MobileActiveView =
  | 'dashboard'
  | 'tasks'
  | 'journal'
  | 'planner'
  | 'calendar'
  | 'finance'
  | 'crm'
  | 'whiteboard'
  | 'insights'
  | 'profile'
  | 'page'
  | 'guide';

const VIEW_TITLES: Record<MobileActiveView, string> = {
  dashboard: 'Trang chủ',
  tasks: 'Công việc & Tập trung',
  journal: 'Nhật ký',
  planner: 'Mục tiêu & Thói quen',
  calendar: 'Bảng lịch',
  finance: 'Tài chính',
  crm: 'Quan hệ (CRM)',
  whiteboard: 'Bảng trắng',
  insights: 'Thống kê Insights',
  profile: 'Hồ sơ & Két sắt',
  page: 'Tài liệu',
  guide: 'Hướng dẫn nhanh',
};

interface MobileTopBarProps {
  activeView: MobileActiveView;
  activePageTitle?: string;
  theme: 'light' | 'dark';
  syncState: SyncState;
  hasCloudUser: boolean;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onBackFromPage: () => void;
}

export function MobileTopBar({
  activeView,
  activePageTitle,
  theme,
  syncState,
  hasCloudUser,
  onToggleTheme,
  onOpenSearch,
  onOpenSettings,
  onBackFromPage,
}: MobileTopBarProps) {
  const title =
    activeView === 'page'
      ? activePageTitle?.trim() || 'Tài liệu'
      : VIEW_TITLES[activeView];

  return (
    <header className="mobile-top-bar">
      <div className="mobile-top-left">
        {activeView === 'page' ? (
          <button
            type="button"
            className="mobile-top-icon-btn"
            onClick={onBackFromPage}
            aria-label="Mở danh sách tài liệu"
          >
            <ArrowLeft size={19} />
          </button>
        ) : (
          <span className="mobile-brand-pill">LN</span>
        )}
        <h1 className="mobile-top-title">{title}</h1>
      </div>

      <div className="mobile-top-actions">
        <button
          type="button"
          className="mobile-top-icon-btn"
          onClick={onOpenSearch}
          aria-label="Tìm kiếm"
        >
          <Search size={18} />
        </button>
        <button
          type="button"
          className="mobile-top-icon-btn"
          onClick={onToggleTheme}
          aria-label="Đổi giao diện Sáng/Tối"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          className="mobile-top-icon-btn mobile-settings-trigger"
          onClick={onOpenSettings}
          aria-label="Cài đặt & Đồng bộ"
        >
          <Settings size={18} />
          <span
            className={`mobile-sync-indicator ${hasCloudUser ? syncState : 'idle'}`}
          />
        </button>
      </div>
    </header>
  );
}

interface MobileBottomNavProps {
  activeView: MobileActiveView;
  moreOpen: boolean;
  onNavigate: (view: MobileActiveView) => void;
  onOpenQuickCapture: () => void;
  onToggleMore: () => void;
}

export function MobileBottomNav({
  activeView,
  moreOpen,
  onNavigate,
  onOpenQuickCapture,
  onToggleMore,
}: MobileBottomNavProps) {
  const isMoreSection =
    moreOpen ||
    !['dashboard', 'tasks', 'calendar', 'finance'].includes(activeView);

  return (
    <nav className="mobile-bottom-nav" aria-label="Điều hướng chính">
      <button
        type="button"
        className={`mobile-tab-item ${
          !moreOpen && activeView === 'dashboard' ? 'active' : ''
        }`}
        onClick={() => onNavigate('dashboard')}
      >
        <Home size={20} />
        <span>Hôm nay</span>
      </button>

      <button
        type="button"
        className={`mobile-tab-item ${
          !moreOpen && activeView === 'tasks' ? 'active' : ''
        }`}
        onClick={() => onNavigate('tasks')}
      >
        <CheckSquare size={20} />
        <span>Việc</span>
      </button>

      <div className="mobile-fab-slot">
        <button
          type="button"
          className="mobile-fab-btn"
          onClick={onOpenQuickCapture}
          aria-label="Thêm nhanh việc, ghi chú hoặc nhật ký"
        >
          <Plus size={24} strokeWidth={2.6} />
        </button>
      </div>

      <button
        type="button"
        className={`mobile-tab-item ${
          !moreOpen && activeView === 'calendar' ? 'active' : ''
        }`}
        onClick={() => onNavigate('calendar')}
      >
        <CalendarDays size={20} />
        <span>Lịch</span>
      </button>

      <button
        type="button"
        className={`mobile-tab-item ${
          !moreOpen && activeView === 'finance' ? 'active' : ''
        }`}
        onClick={() => onNavigate('finance')}
      >
        <Wallet size={20} />
        <span>Tài chính</span>
      </button>

      <button
        type="button"
        className={`mobile-tab-item ${isMoreSection ? 'active' : ''}`}
        onClick={onToggleMore}
      >
        <Menu size={20} />
        <span>Thêm</span>
      </button>
    </nav>
  );
}

interface MobileMoreSheetProps {
  isOpen: boolean;
  activeView: MobileActiveView;
  activePageId: number | null;
  pages: Page[];
  onClose: () => void;
  onNavigate: (view: MobileActiveView) => void;
  onOpenPage: (pageId: number) => void;
  onCreatePage: () => void;
  onDeletePage: (e: React.MouseEvent, id?: number) => void;
  onOpenFocus: () => void;
}

export function MobileMoreSheet({
  isOpen,
  activeView,
  activePageId,
  pages,
  onClose,
  onNavigate,
  onOpenPage,
  onCreatePage,
  onDeletePage,
  onOpenFocus,
}: MobileMoreSheetProps) {
  const [typeFilter, setTypeFilter] = useState<EntityType | 'all'>('all');

  const pinnedPages = useMemo(
    () => pages.filter((p) => p.isPinned),
    [pages]
  );

  const filteredPages = useMemo(() => {
    if (typeFilter === 'all') return pages;
    return pages.filter((p) => (p.entityType || 'doc') === typeFilter);
  }, [pages, typeFilter]);

  if (!isOpen) return null;

  const secondaryItems: Array<{
    view?: MobileActiveView;
    label: string;
    icon: React.ReactNode;
    badgeClass: string;
    action?: () => void;
  }> = [
    {
      view: 'finance',
      label: 'Tài chính',
      icon: <Wallet size={20} />,
      badgeClass: 'icon-finance',
    },
    {
      view: 'journal',
      label: 'Nhật ký',
      icon: <BookHeart size={20} />,
      badgeClass: 'icon-journal',
    },
    {
      view: 'planner',
      label: 'Mục tiêu',
      icon: <Target size={20} />,
      badgeClass: 'icon-planner',
    },
    {
      view: 'crm',
      label: 'Quan hệ',
      icon: <Users size={20} />,
      badgeClass: 'icon-crm',
    },
    {
      view: 'whiteboard',
      label: 'Bảng trắng',
      icon: <Palette size={20} />,
      badgeClass: 'icon-whiteboard',
    },
    {
      view: 'insights',
      label: 'Thống kê',
      icon: <BarChart3 size={20} />,
      badgeClass: 'icon-insights',
    },
    {
      view: 'profile',
      label: 'Hồ sơ',
      icon: <UserCheck size={20} />,
      badgeClass: 'icon-profile',
    },
    {
      label: 'Focus Timer',
      icon: <Timer size={20} />,
      badgeClass: 'icon-tasks',
      action: () => {
        onClose();
        onOpenFocus();
      },
    },
    {
      view: 'guide',
      label: 'Hướng dẫn',
      icon: <BookOpen size={20} />,
      badgeClass: 'icon-guide',
    },
  ];

  return (
    <div className="mobile-sheet-backdrop" onClick={onClose}>
      <div
        className="mobile-sheet-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mobile-sheet-handle" />
        <div className="mobile-sheet-header">
          <strong>Khám phá &amp; Tài liệu</strong>
          <button
            type="button"
            className="mobile-top-icon-btn"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mobile-sheet-body">
          {/* Tầng 1: Lưới icon pastel 4 cột gọn gàng */}
          <div className="mobile-more-grid">
            {secondaryItems.map((item) => {
              const isActive = item.view && activeView === item.view;
              return (
                <button
                  key={item.label}
                  type="button"
                  className={`mobile-more-tile ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    if (item.action) {
                      item.action();
                    } else if (item.view) {
                      onNavigate(item.view);
                      onClose();
                    }
                  }}
                >
                  <span className={`mobile-more-icon ${item.badgeClass}`}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tầng 2: Tài liệu đã ghim & toàn bộ tài liệu Google Docs */}
          <div className="mobile-docs-section">
            <div className="mobile-docs-header">
              <span>Tài liệu Google Docs ({pages.length})</span>
              <button
                type="button"
                className="btn-next-pill"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => {
                  onClose();
                  onCreatePage();
                }}
              >
                <Plus size={13} /> Tạo trang
              </button>
            </div>

            <div className="mobile-type-pills">
              <button
                type="button"
                className={typeFilter === 'all' ? 'active' : ''}
                onClick={() => setTypeFilter('all')}
              >
                Tất cả
              </button>
              {(Object.keys(ENTITY_TYPE_META) as EntityType[]).map((et) => (
                <button
                  key={et}
                  type="button"
                  className={typeFilter === et ? 'active' : ''}
                  onClick={() => setTypeFilter(et)}
                >
                  {ENTITY_TYPE_META[et].icon} {ENTITY_TYPE_META[et].label}
                </button>
              ))}
            </div>

            {pinnedPages.length > 0 && typeFilter === 'all' && (
              <div className="mobile-doc-group">
                <div className="mobile-doc-group-label">
                  <Pin size={11} /> Đã ghim
                </div>
                {pinnedPages.map((p) => (
                  <div
                    key={`mpin-${p.id}`}
                    className={`mobile-doc-row ${
                      activeView === 'page' && activePageId === p.id
                        ? 'active'
                        : ''
                    }`}
                    onClick={() => {
                      if (p.id) {
                        onOpenPage(p.id);
                        onClose();
                      }
                    }}
                  >
                    <Pin size={13} className="pinned-icon" />
                    <span className="mobile-doc-title">
                      {p.title || 'Không tiêu đề'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="mobile-doc-group">
              {filteredPages.length === 0 ? (
                <p className="muted-hint" style={{ fontSize: 13, padding: '8px 2px' }}>
                  Chưa có trang tài liệu nào trong mục này.
                </p>
              ) : (
                filteredPages.map((p) => (
                  <div
                    key={`mdoc-${p.id}`}
                    className={`mobile-doc-row ${
                      activeView === 'page' && activePageId === p.id
                        ? 'active'
                        : ''
                    }`}
                    onClick={() => {
                      if (p.id) {
                        onOpenPage(p.id);
                        onClose();
                      }
                    }}
                  >
                    <span className="mobile-doc-emoji">
                      {ENTITY_TYPE_META[p.entityType || 'doc']?.icon || '📄'}
                    </span>
                    <span className="mobile-doc-title">
                      {p.title || 'Không tiêu đề'}
                    </span>
                    <button
                      type="button"
                      className="mobile-doc-del"
                      onClick={(e) => onDeletePage(e, p.id)}
                      aria-label="Xóa trang"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface MobileSearchSheetProps {
  isOpen: boolean;
  pages: Page[];
  tasks: TaskItem[];
  people: PersonContact[];
  onClose: () => void;
  onOpenPage: (pageId: number) => void;
  onNavigate: (view: MobileActiveView) => void;
}

export function MobileSearchSheet({
  isOpen,
  pages,
  tasks,
  people,
  onClose,
  onOpenPage,
  onNavigate,
}: MobileSearchSheetProps) {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        pages: pages.slice(0, 6),
        tasks: tasks.filter((t) => t.status !== 'done').slice(0, 5),
        people: [] as PersonContact[],
      };
    }
    return {
      pages: pages
        .filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.tags || []).some((t) => t.toLowerCase().includes(q)) ||
            extractTextFromPage(p).toLowerCase().includes(q)
        )
        .slice(0, 10),
      tasks: tasks
        .filter((t) => t.title.toLowerCase().includes(q))
        .slice(0, 8),
      people: people
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.talkingPoints || '').toLowerCase().includes(q)
        )
        .slice(0, 6),
    };
  }, [query, pages, tasks, people]);

  if (!isOpen) return null;

  return (
    <div className="mobile-sheet-backdrop" onClick={onClose}>
      <div
        className="mobile-sheet-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mobile-sheet-handle" />
        <div className="mobile-sheet-header">
          <div className="mobile-search-input-wrap">
            <Search size={16} />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tài liệu, công việc, CRM..."
            />
            {query && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setQuery('')}
              >
                <X size={15} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="cal-btn"
            onClick={onClose}
            style={{ padding: '6px 11px' }}
          >
            Đóng
          </button>
        </div>

        <div className="mobile-sheet-body">
          {results.pages.length > 0 && (
            <div className="mobile-doc-group">
              <div className="mobile-doc-group-label">
                <FileText size={11} /> Tài liệu
              </div>
              {results.pages.map((p) => (
                <div
                  key={`sp-${p.id}`}
                  className="mobile-doc-row"
                  onClick={() => {
                    if (p.id) {
                      onOpenPage(p.id);
                      onClose();
                    }
                  }}
                >
                  <span className="mobile-doc-emoji">
                    {ENTITY_TYPE_META[p.entityType || 'doc']?.icon || '📄'}
                  </span>
                  <span className="mobile-doc-title">
                    {p.title || 'Không tiêu đề'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {results.tasks.length > 0 && (
            <div className="mobile-doc-group">
              <div className="mobile-doc-group-label">
                <CheckSquare size={11} /> Công việc
              </div>
              {results.tasks.map((t) => (
                <div
                  key={`st-${t.id}`}
                  className="mobile-doc-row"
                  onClick={() => {
                    onNavigate('tasks');
                    onClose();
                  }}
                >
                  <span className="mobile-doc-title">{t.title}</span>
                  {t.date && (
                    <span className="muted-hint" style={{ fontSize: 11.5 }}>
                      {t.date}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {results.people.length > 0 && (
            <div className="mobile-doc-group">
              <div className="mobile-doc-group-label">
                <Users size={11} /> Quan hệ (CRM)
              </div>
              {results.people.map((person) => (
                <div
                  key={`spe-${person.id}`}
                  className="mobile-doc-row"
                  onClick={() => {
                    onNavigate('crm');
                    onClose();
                  }}
                >
                  <span className="mobile-doc-title">{person.name}</span>
                  <span className="muted-hint" style={{ fontSize: 11.5 }}>
                    {person.relation}
                  </span>
                </div>
              ))}
            </div>
          )}

          {results.pages.length === 0 &&
            results.tasks.length === 0 &&
            results.people.length === 0 && (
              <p className="muted-hint" style={{ textAlign: 'center', padding: 20 }}>
                Không tìm thấy kết quả phù hợp.
              </p>
            )}
        </div>
      </div>
    </div>
  );
}
