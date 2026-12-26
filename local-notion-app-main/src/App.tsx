
import { ProfileView } from './components/ProfileView';
import { DriveSyncWidget } from './components/DriveSyncWidget';
import { FloatingFocusBar } from './components/FloatingFocusBar';
import { TasksWorkspaceView } from './components/TasksWorkspaceView';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import {
  MobileBottomNav,
  MobileMoreSheet,
  MobileSearchSheet,
  MobileTopBar,
} from './components/MobileShell';
import { useIsMobile } from './hooks/useIsMobile';
import { useFocus } from './contexts/FocusContext';
import { CrmView } from './components/CrmView';
import { FinanceView } from './components/FinanceView';
import { WhiteboardView } from './components/WhiteboardView';
import { InsightsView } from './components/InsightsView';
import { WikiLinksBar } from './components/WikiLinksBar';
import { AiSettingsWidget } from './components/AiSettingsWidget';
import { PageAiAssistant } from './components/PageAiAssistant';
import { AiChatDrawer } from './components/AiChatDrawer';
import {
  buildAllLinkTargets,
  findBacklinksForTitle,
  type LinkTarget,
} from './utils/backlinks';
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  FileText,
  Plus,
  Trash2,
  Search,
  Moon,
  Sun,
  Pin,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  BookOpen,
  CalendarDays,
  BookHeart,
  Target,
  Home,
  UserCheck,
  Tag,
  X,
  Flame,
  Cloud,
  LogOut,
  CheckSquare,
  Zap,
  Users,
  Palette,
  BarChart3,
  Link2,
  Settings,
  Info,
  ExternalLink,
  Lock,
  Wallet,
} from 'lucide-react';
import {
  db,
  ensureDefaultLifeAreas,
  ENTITY_TYPE_META,
  extractTextFromPage,
  type EntityType,
  type Page,
} from './db';
import {
  countWordsAndReadingTime,
  EMPTY_TIPTAP_DOC,
  extractLegacyGoogleDoc,
} from './utils/tiptapContent';
import {
  Editor,
  type SaveDocPayload,
  type SaveEncryptedDocPayload,
  type ToggleLockPayload,
} from './components/Editor';
import { Guide } from './components/Guide';
import { CalendarView } from './components/CalendarView';
import { DashboardView } from './components/DashboardView';
import { JournalView } from './components/JournalView';
import { PlannerView, calculateStreak } from './components/PlannerView';
import type { User } from 'firebase/auth';
import {
  isFirebaseConfigured,
  signInWithGoogle,
  signOutFirebase,
  subscribeAuth,
} from './utils/firebase.ts';
import { startFirestoreSync, type SyncStatus } from './utils/firebaseSync';

type ActiveView = 'dashboard' | 'tasks' | 'journal' | 'planner' | 'calendar' | 'finance' | 'crm' | 'whiteboard' | 'insights' | 'profile' | 'page' | 'guide';

export default function App() {
  const pages = useLiveQuery(() => db.pages.toArray());
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];
  const journals = useLiveQuery(() => db.journals.toArray()) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray()) ?? [];
  const quickNotes = useLiveQuery(() => db.quickNotes.toArray()) ?? [];
  const lifeAreas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];
  const people = useLiveQuery(() => db.people.toArray()) ?? [];
  const goals = useLiveQuery(() => db.goals.toArray()) ?? [];
  const whiteboards = useLiveQuery(() => db.whiteboards.toArray()) ?? [];
  const isMobile = useIsMobile();
  const { setDockOpen } = useFocus();

  const [activeId, setActiveId] = useState<number | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [search, setSearch] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobilePageMetaOpen, setMobilePageMetaOpen] = useState(false);
  const [activeWhiteboardId, setActiveWhiteboardId] = useState<number | null>(null);
  const [pageTypeFilter, setPageTypeFilter] = useState<EntityType | 'all'>('all');
  const [summaryDraft, setSummaryDraft] = useState('');
  const [showBacklinks, setShowBacklinks] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [tagInput, setTagInput] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [pageStats, setPageStats] = useState<{ wordCount: number; readingMinutes: number }>({
    wordCount: 0,
    readingMinutes: 0,
  });
  const [displayName, setDisplayName] = useState<string>(
    () => localStorage.getItem('local_notion_display_name') || 'Bạn'
  );
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    state: 'idle',
    message: 'Chưa đăng nhập Cloud',
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const activeIdRef = useRef<number | null>(null);
  activeIdRef.current = activeId;

  const isComposingTitleRef = useRef(false);
  const isTitleFocusedRef = useRef(false);
  const titleSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTitleRef = useRef<{ pageId: number; title: string } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    void ensureDefaultLifeAreas();
  }, []);

  useEffect(() => {
    const syncName = () => {
      setDisplayName(localStorage.getItem('local_notion_display_name') || 'Bạn');
    };
    window.addEventListener('storage', syncName);
    window.addEventListener('local-notion-name-updated', syncName);
    return () => {
      window.removeEventListener('storage', syncName);
      window.removeEventListener('local-notion-name-updated', syncName);
    };
  }, []);

  // Theo dõi trạng thái đăng nhập Firebase
  useEffect(() => {
    return subscribeAuth((user) => {
      setCloudUser(user);
      if (!user) {
        setSyncStatus({ state: 'idle', message: 'Chưa đăng nhập Cloud' });
      }
    });
  }, []);

  // Tự động bật đồng bộ 2 chiều Realtime với Firestore khi đã đăng nhập
  useEffect(() => {
    if (!cloudUser) return;
    const stopSync = startFirestoreSync(cloudUser.uid, setSyncStatus);
    return () => stopSync();
  }, [cloudUser]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAiChatOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickCaptureOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setAiChatOpen(false);
        setMobileMoreOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const overallStreak = useMemo(() => {
    const dateSet = new Set<string>();
    habits.forEach((h) => (h.completedDates || []).forEach((d) => dateSet.add(d)));
    journals.forEach((j) => dateSet.add(j.date));
    return calculateStreak(Array.from(dateSet));
  }, [habits, journals]);

  const activePage = pages?.find((p) => p.id === activeId);

  const flushPendingTitle = useCallback(() => {
    if (titleSaveTimerRef.current) {
      clearTimeout(titleSaveTimerRef.current);
      titleSaveTimerRef.current = null;
    }
    const pending = pendingTitleRef.current;
    if (pending) {
      pendingTitleRef.current = null;
      void db.pages.update(pending.pageId, {
        title: pending.title,
        updatedAt: Date.now(),
      });
    }
  }, []);

  // Đồng bộ titleDraft khi đổi trang hoặc khi đồng bộ từ thiết bị khác lúc không gõ
  useEffect(() => {
    flushPendingTitle();
    setTitleDraft(activePage?.title ?? '');
    setSummaryDraft(activePage?.summary ?? '');
    setShowBacklinks(false);
    setMobilePageMetaOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage?.id]);

  useEffect(() => {
    if (
      activePage &&
      !isTitleFocusedRef.current &&
      !isComposingTitleRef.current &&
      !pendingTitleRef.current
    ) {
      setTitleDraft(activePage.title);
    }
  }, [activePage?.title, activePage]);

  useEffect(() => {
    return () => {
      flushPendingTitle();
    };
  }, [flushPendingTitle]);

  const searchResults = useMemo(() => {
    if (!pages || !search.trim()) return null;
    const q = search.toLowerCase().trim();
    return pages.filter((p) => {
      const inTitle = p.title.toLowerCase().includes(q);
      const inTags = p.tags?.some((t) => t.toLowerCase().includes(q));
      const inContent = extractTextFromPage(p).toLowerCase().includes(q);
      return inTitle || inTags || inContent;
    });
  }, [pages, search]);

  const activePageBacklinks = useMemo(() => {
    if (!activePage || !pages) return [];
    return findBacklinksForTitle(activePage.title, activePage.id ?? null, {
      journals,
      tasks,
      quickNotes,
      pages,
    });
  }, [activePage, journals, tasks, quickNotes, pages]);

  const handleJumpTarget = useCallback((target: LinkTarget) => {
    if (target.kind === 'page') {
      setActiveId(target.id);
      setActiveView('page');
    } else if (target.kind === 'person') {
      setActiveView('crm');
    } else if (target.kind === 'goal') {
      setActiveView('planner');
    } else if (target.kind === 'whiteboard') {
      setActiveWhiteboardId(target.id);
      setActiveView('whiteboard');
    }
  }, []);

  const handleCreatePageFromLink = useCallback(async (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    const id = await db.pages.add({
      title: clean,
      content: [],
      docJson: EMPTY_TIPTAP_DOC,
      contentVersion: 'tiptap-v1',
      wordCount: 0,
      parentId: null,
      isPinned: false,
      tags: [],
      entityType: 'doc',
      areaId: null,
      summary: '',
      updatedAt: Date.now(),
    });
    setActiveId(Number(id));
    setActiveView('page');
  }, []);

  const pinnedPages = useMemo(
    () => pages?.filter((p) => p.isPinned) ?? [],
    [pages]
  );

  const createPage = async (parentId: number | null = null) => {
    flushPendingTitle();
    const id = await db.pages.add({
      title: 'Trang mới',
      content: [],
      docJson: EMPTY_TIPTAP_DOC,
      contentVersion: 'tiptap-v1',
      wordCount: 0,
      parentId,
      isPinned: false,
      tags: [],
      entityType: pageTypeFilter === 'all' ? 'doc' : pageTypeFilter,
      areaId: null,
      summary: '',
      updatedAt: Date.now(),
    });
    if (parentId !== null) {
      setExpandedIds((prev) => ({ ...prev, [parentId]: true }));
    }
    setActiveView('page');
    setActiveId(Number(id));
  };

  const deletePage = async (e: React.MouseEvent, id?: number) => {
    e.stopPropagation();
    if (!id) return;
    const children = await db.pages.where('parentId').equals(id).toArray();
    for (const child of children) {
      if (child.id) await db.pages.update(child.id, { parentId: null });
    }
    await db.pages.delete(id);
    if (activeId === id) setActiveId(null);
  };

  const togglePin = async (e: React.MouseEvent, page: Page) => {
    e.stopPropagation();
    if (!page.id) return;
    await db.pages.update(page.id, { isPinned: !page.isPinned });
  };

  const scheduleTitleSave = (pageId: number, newTitle: string) => {
    pendingTitleRef.current = { pageId, title: newTitle };
    if (titleSaveTimerRef.current) {
      clearTimeout(titleSaveTimerRef.current);
    }
    titleSaveTimerRef.current = setTimeout(() => {
      titleSaveTimerRef.current = null;
      const pending = pendingTitleRef.current;
      if (pending && !isComposingTitleRef.current) {
        pendingTitleRef.current = null;
        void db.pages.update(pending.pageId, {
          title: pending.title,
          updatedAt: Date.now(),
        });
      }
    }, 250);
  };

  const saveTiptapDocForPage = useCallback(
    async (pageId: number, payload: SaveDocPayload) => {
      await db.pages.update(pageId, {
        docJson: payload.docJson,
        contentVersion: payload.contentVersion,
        wordCount: payload.wordCount,
        updatedAt: Date.now(),
      });
    },
    []
  );

  const saveEncryptedDocForPage = useCallback(
    async (pageId: number, payload: SaveEncryptedDocPayload) => {
      await db.pages.update(pageId, {
        isLocked: true,
        docJson: undefined,
        content: [],
        encryptedIv: payload.encryptedIv,
        encryptedBody: payload.encryptedBody,
        contentVersion: payload.contentVersion,
        wordCount: payload.wordCount,
        updatedAt: Date.now(),
      });
    },
    []
  );

  const toggleLockForPage = useCallback(
    async (pageId: number, payload: ToggleLockPayload) => {
      if (payload.isLocked) {
        await db.pages.update(pageId, {
          isLocked: true,
          docJson: undefined,
          content: [],
          encryptedIv: payload.encryptedIv,
          encryptedBody: payload.encryptedBody,
          contentVersion: 'tiptap-v1',
          wordCount: payload.wordCount,
          updatedAt: Date.now(),
        });
      } else {
        await db.pages.update(pageId, {
          isLocked: false,
          docJson: payload.docJson,
          encryptedIv: undefined,
          encryptedBody: undefined,
          contentVersion: 'tiptap-v1',
          wordCount: payload.wordCount,
          updatedAt: Date.now(),
        });
      }
    },
    []
  );

  const detachLegacyGoogleDoc = useCallback(async (pageId: number) => {
    const existing = await db.pages.get(pageId);
    if (!existing) return;
    const nextLegacyContent = Array.isArray(existing.content)
      ? existing.content.filter((b) => !(b && typeof b === 'object' && b.type === 'googleDoc'))
      : [];
    await db.pages.update(pageId, {
      googleDocId: undefined,
      googleDocUrl: undefined,
      googleDocTitle: undefined,
      googleDocSyncedAt: undefined,
      content: nextLegacyContent,
      updatedAt: Date.now(),
    });
  }, []);

  const addTag = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key !== 'Enter' || !tagInput.trim() || !activePage?.id) return;
    e.preventDefault();
    const newTag = tagInput.trim();
    const currentTags = activePage.tags || [];
    if (!currentTags.includes(newTag)) {
      await db.pages.update(activePage.id, {
        tags: [...currentTags, newTag],
      });
    }
    setTagInput('');
  };

  const removeTag = async (tagToRemove: string) => {
    if (!activePage?.id) return;
    await db.pages.update(activePage.id, {
      tags: (activePage.tags || []).filter((t) => t !== tagToRemove),
    });
  };

  const handleGoogleLogin = async () => {
    try {
      await signInWithGoogle();
    } catch (err: any) {
      alert('❌ Đăng nhập thất bại: ' + err.message);
    }
  };

  const handleGoogleLogout = async () => {
    await signOutFirebase();
  };

  const renderPageTree = (parentId: number | null = null, depth = 0) => {
    if (!pages) return null;
    const children = pages.filter((p) => {
      if (pageTypeFilter !== 'all') {
        return depth === 0 && (p.entityType || 'doc') === pageTypeFilter;
      }
      return (p.parentId ?? null) === parentId;
    });
    if (children.length === 0) return null;

    return children.map((page) => {
      const hasChildren = pages.some((p) => p.parentId === page.id);
      const isExpanded = Boolean(page.id && expandedIds[page.id]);

      return (
        <div key={page.id}>
          <div
            className={`page-item ${
              activeView === 'page' && page.id === activeId ? 'active' : ''
            }`}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            onClick={() => {
              setActiveView('page');
              setActiveId(page.id ?? null);
            }}
          >
            <div className="page-item-left">
              <button
                className="chevron-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  if (page.id) {
                    setExpandedIds((prev) => ({
                      ...prev,
                      [page.id!]: !prev[page.id!],
                    }));
                  }
                }}
                style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
              >
                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
              <span className="page-type-mini-icon" title={ENTITY_TYPE_META[page.entityType || 'doc']?.label}>
                {ENTITY_TYPE_META[page.entityType || 'doc']?.icon || '📄'}
              </span>
              <span className="page-title-text">
                {page.title || 'Không tiêu đề'}
              </span>
              {page.isLocked && (
                <Lock size={11} className="page-locked-mini-icon" />
              )}
            </div>
            <div className="page-actions">
              <button
                className="action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  createPage(page.id ?? null);
                }}
                title="Thêm trang con"
              >
                <Plus size={13} />
              </button>
              <button
                className={`action-btn ${page.isPinned ? 'pinned' : ''}`}
                onClick={(e) => togglePin(e, page)}
                title={page.isPinned ? 'Bỏ ghim' : 'Ghim trang'}
              >
                <Pin size={13} />
              </button>
              <button
                className="action-btn delete-btn"
                onClick={(e) => deletePage(e, page.id)}
                title="Xóa trang"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          {isExpanded && renderPageTree(page.id ?? null, depth + 1)}
        </div>
      );
    });
  };

  const isPageView = (activeView === 'page' && Boolean(activePage)) || activeView === 'whiteboard';

  const activeGoogleDocUrl = useMemo(() => {
    return extractLegacyGoogleDoc(activePage)?.url ?? null;
  }, [activePage]);

  const allLinkTargets = useMemo(
    () =>
      buildAllLinkTargets({
        pages: pages ?? [],
        people,
        goals,
        whiteboards,
      }),
    [pages, people, goals, whiteboards]
  );

  const activePagePlainText = useMemo(() => {
    if (!activePage || activePage.isLocked) return '';
    return extractTextFromPage(activePage);
  }, [activePage]);

  const activePageBreadcrumb = useMemo(() => {
    if (!activePage || !pages) return [] as Page[];
    const chain: Page[] = [];
    const seen = new Set<number>();
    let curParentId = activePage.parentId;
    while (curParentId !== null && !seen.has(curParentId)) {
      seen.add(curParentId);
      const parent = pages.find((p) => p.id === curParentId);
      if (!parent) break;
      chain.unshift(parent);
      curParentId = parent.parentId;
    }
    return chain;
  }, [activePage, pages]);

  useEffect(() => {
    if (!activePage) {
      setPageStats({ wordCount: 0, readingMinutes: 0 });
      return;
    }
    setPageStats(countWordsAndReadingTime(activePagePlainText));
  }, [activePage?.id, activePagePlainText]);

  return (
    <div className={`app-layout ${isMobile ? 'is-mobile-shell' : ''}`}>
      {isMobile && (
        <MobileTopBar
          activeView={activeView}
          activePageTitle={activePage?.title}
          theme={theme}
          syncState={syncStatus.state}
          hasCloudUser={Boolean(cloudUser)}
          onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          onOpenSearch={() => setMobileSearchOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onBackFromPage={() => setMobileMoreOpen(true)}
        />
      )}

      {!isMobile && sidebarOpen && (
        <aside className="sidebar">
          {/* Lỗ gáy sổ trang trí giống phong cách sổ tay */}
          <div className="sidebar-binder-dots" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>

          <div className="sidebar-header">
            <div className="brand-logo" onClick={() => setActiveView('dashboard')}>
              <span className="brand-mark">LN</span>
              <span className="brand-divider">|</span>
              <span className="brand-word">Long_Afternoon</span>
            </div>
            <div className="header-actions">
              <button
                className="icon-btn"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                title="Đổi giao diện Sáng/Tối"
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                className="icon-btn"
                onClick={() => setSidebarOpen(false)}
                title="Ẩn Sidebar (Ctrl+\)"
              >
                <PanelLeftClose size={15} />
              </button>
            </div>
          </div>

          <div className="search-box">
            <Search size={14} />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Tìm toàn văn (Ctrl+K)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              type="button"
              className="qc-sidebar-trigger"
              onClick={() => setQuickCaptureOpen(true)}
              title="Bắt việc / Ghi chú nhanh (Ctrl+Shift+K)"
            >
              <Zap size={13} />
            </button>
          </div>

          {/* Menu điều hướng chính với icon pastel */}
          <div className="nav-group">
            <button
              className={`guide-nav-btn ${activeView === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveView('dashboard')}
            >
              <span className="nav-icon-badge icon-home">
                <Home size={14} />
              </span>
              <span>Trang chủ</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'tasks' ? 'active' : ''}`}
              onClick={() => setActiveView('tasks')}
            >
              <span className="nav-icon-badge icon-tasks">
                <CheckSquare size={14} />
              </span>
              <span>Công việc &amp; Tập trung</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'journal' ? 'active' : ''}`}
              onClick={() => setActiveView('journal')}
            >
              <span className="nav-icon-badge icon-journal">
                <BookHeart size={14} />
              </span>
              <span>Nhật ký hằng ngày</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'planner' ? 'active' : ''}`}
              onClick={() => setActiveView('planner')}
            >
              <span className="nav-icon-badge icon-planner">
                <Target size={14} />
              </span>
              <span>Mục tiêu & Thói quen</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'calendar' ? 'active' : ''}`}
              onClick={() => setActiveView('calendar')}
            >
              <span className="nav-icon-badge icon-calendar">
                <CalendarDays size={14} />
              </span>
              <span>Bảng lịch</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'finance' ? 'active' : ''}`}
              onClick={() => setActiveView('finance')}
            >
              <span className="nav-icon-badge icon-finance">
                <Wallet size={14} />
              </span>
              <span>Tài chính</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'crm' ? 'active' : ''}`}
              onClick={() => setActiveView('crm')}
            >
              <span className="nav-icon-badge icon-crm">
                <Users size={14} />
              </span>
              <span>Quan hệ (CRM)</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'whiteboard' ? 'active' : ''}`}
              onClick={() => setActiveView('whiteboard')}
            >
              <span className="nav-icon-badge icon-whiteboard">
                <Palette size={14} />
              </span>
              <span>Bảng trắng (Sơ đồ)</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'insights' ? 'active' : ''}`}
              onClick={() => setActiveView('insights')}
            >
              <span className="nav-icon-badge icon-insights">
                <BarChart3 size={14} />
              </span>
              <span>Thống kê (Insights)</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'profile' ? 'active' : ''}`}
              onClick={() => setActiveView('profile')}
            >
              <span className="nav-icon-badge icon-profile">
                <UserCheck size={14} />
              </span>
              <span>Hồ sơ</span>
            </button>
            <button
              className={`guide-nav-btn ${activeView === 'guide' ? 'active' : ''}`}
              onClick={() => setActiveView('guide')}
            >
              <span className="nav-icon-badge icon-guide">
                <BookOpen size={14} />
              </span>
              <span>Hướng dẫn sử dụng</span>
            </button>
          </div>

          <button className="new-page-btn" onClick={() => createPage(null)}>
            <Plus size={15} />
            <span>Tạo trang tài liệu</span>
          </button>

          <nav className="page-list">
            {searchResults ? (
              <>
                <div className="section-label">
                  Kết quả tìm kiếm ({searchResults.length})
                </div>
                {searchResults.map((page) => (
                  <div
                    key={page.id}
                    className={`page-item ${
                      activeView === 'page' && page.id === activeId ? 'active' : ''
                    }`}
                    onClick={() => {
                      setActiveView('page');
                      setActiveId(page.id ?? null);
                    }}
                  >
                    <div className="page-item-left">
                      <FileText size={14} />
                      <span className="page-title-text">
                        {page.title || 'Không tiêu đề'}
                      </span>
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <>
                {pinnedPages.length > 0 && (
                  <div className="sidebar-section">
                    <div className="section-label">Đã ghim</div>
                    {pinnedPages.map((page) => (
                      <div
                        key={`pin-${page.id}`}
                        className={`page-item ${
                          activeView === 'page' && page.id === activeId
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => {
                          setActiveView('page');
                          setActiveId(page.id ?? null);
                        }}
                      >
                        <div className="page-item-left">
                          <Pin size={13} className="pinned-icon" />
                          <span className="page-title-text">
                            {page.title || 'Không tiêu đề'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="sidebar-section">
                  <div className="section-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Tài liệu</span>
                    <div className="sidebar-type-filter">
                      <button
                        type="button"
                        className={pageTypeFilter === 'all' ? 'active' : ''}
                        onClick={() => setPageTypeFilter('all')}
                        title="Tất cả loại"
                      >
                        All
                      </button>
                      {(Object.keys(ENTITY_TYPE_META) as EntityType[]).map((et) => (
                        <button
                          key={et}
                          type="button"
                          className={pageTypeFilter === et ? 'active' : ''}
                          onClick={() => setPageTypeFilter(et)}
                          title={ENTITY_TYPE_META[et].label}
                        >
                          {ENTITY_TYPE_META[et].icon}
                        </button>
                      ))}
                    </div>
                  </div>
                  {renderPageTree(null, 0)}
                </div>
              </>
            )}
          </nav>

          {/* Nút Cài đặt gọn dưới cùng (gộp Hồ sơ, Cloud Sync & Drive Backup) */}
          <div className="sidebar-bottom">
            <button
              type="button"
              className={`sidebar-settings-btn ${settingsOpen ? 'active' : ''}`}
              onClick={() => setSettingsOpen(true)}
              title="Cài đặt: Hồ sơ, Đồng bộ Cloud & Google Drive"
            >
              <span className="sidebar-settings-left">
                <Settings size={15} />
                <span>Cài đặt</span>
              </span>
              <span className="sidebar-settings-right">
                <span
                  className={`sync-dot ${cloudUser ? syncStatus.state : 'idle'}`}
                  title={cloudUser ? syncStatus.message : 'Chưa đăng nhập Cloud'}
                />
                <span className="sidebar-settings-user">{displayName}</span>
              </span>
            </button>
          </div>
        </aside>
      )}

      <main className={`main-content ${isPageView ? 'page-view-mode' : ''}`}>
        {!isMobile && !sidebarOpen && (
          <button
            className="floating-open-btn"
            onClick={() => setSidebarOpen(true)}
            title="Hiện Sidebar (Ctrl+\)"
          >
            <PanelLeftOpen size={18} />
          </button>
        )}

        {activeView === 'dashboard' ? (
          <DashboardView
            onNavigate={(v) => setActiveView(v)}
            onCreatePage={() => createPage(null)}
            onJumpTarget={handleJumpTarget}
            onCreatePageFromLink={(title) => void handleCreatePageFromLink(title)}
          />
        ) : activeView === 'tasks' ? (
          <TasksWorkspaceView />
        ) : activeView === 'journal' ? (
          <JournalView
            onJumpTarget={handleJumpTarget}
            onCreatePageFromLink={(title) => void handleCreatePageFromLink(title)}
            onOpenAiSettings={() => setSettingsOpen(true)}
          />
        ) : activeView === 'planner' ? (
          <PlannerView />
        ) : activeView === 'calendar' ? (
          <CalendarView />
        ) : activeView === 'finance' ? (
          <FinanceView />
        ) : activeView === 'crm' ? (
          <CrmView />
        ) : activeView === 'whiteboard' ? (
          <WhiteboardView theme={theme} initialBoardId={activeWhiteboardId} />
        ) : activeView === 'insights' ? (
          <InsightsView />
        ) : activeView === 'profile' ? (
          <ProfileView />
        ) : activeView === 'guide' ? (
          <Guide />
        ) : activePage ? (
          <div className={`workspace-grid ${!sidebarOpen ? 'sidebar-hidden' : ''}`}>
            <div className="editor-container">
              <div className="page-header-compact">
                <div className="ed-breadcrumb" aria-label="Đường dẫn trang">
                  <span className="ed-breadcrumb-type">
                    {ENTITY_TYPE_META[activePage.entityType || 'doc']?.icon}{' '}
                    {ENTITY_TYPE_META[activePage.entityType || 'doc']?.label}
                  </span>
                  {activePageBreadcrumb.map((ancestor) => (
                    <span key={ancestor.id} className="ed-breadcrumb-seg">
                      <span className="ed-breadcrumb-sep">/</span>
                      <button
                        type="button"
                        className="ed-breadcrumb-link"
                        onClick={() => {
                          if (ancestor.id) setActiveId(ancestor.id);
                        }}
                      >
                        {ancestor.title || 'Không tiêu đề'}
                      </button>
                    </span>
                  ))}
                  <span className="ed-breadcrumb-sep">/</span>
                  <span className="ed-breadcrumb-current">
                    {titleDraft || activePage.title || 'Không tiêu đề'}
                  </span>
                </div>

                <input
                  className="title-input"
                  lang="vi"
                  value={titleDraft}
                  onFocus={() => {
                    isTitleFocusedRef.current = true;
                  }}
                  onCompositionStart={() => {
                    isComposingTitleRef.current = true;
                  }}
                  onCompositionEnd={(e) => {
                    isComposingTitleRef.current = false;
                    const val = e.currentTarget.value;
                    setTitleDraft(val);
                    if (activePage.id) {
                      scheduleTitleSave(activePage.id, val);
                    }
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTitleDraft(val);
                    if (!isComposingTitleRef.current && activePage.id) {
                      scheduleTitleSave(activePage.id, val);
                    }
                  }}
                  onBlur={() => {
                    isTitleFocusedRef.current = false;
                    if (activePage.id) {
                      pendingTitleRef.current = {
                        pageId: activePage.id,
                        title: titleDraft,
                      };
                      flushPendingTitle();
                    }
                  }}
                  placeholder="Tiêu đề trang..."
                />

                {isMobile && (
                  <div className="mobile-page-quick-bar">
                    <button
                      type="button"
                      className={`mobile-page-meta-toggle ${
                        mobilePageMetaOpen ? 'active' : ''
                      }`}
                      onClick={() => setMobilePageMetaOpen((v) => !v)}
                    >
                      <Info size={13} />
                      <span>
                        Thông tin &amp; Backlinks ({activePageBacklinks.length})
                      </span>
                    </button>
                    {activeGoogleDocUrl && (
                      <a
                        href={activeGoogleDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mobile-open-gdocs-btn"
                      >
                        <ExternalLink size={13} /> Mở app Docs
                      </a>
                    )}
                  </div>
                )}

                {(!isMobile || mobilePageMetaOpen) && (
                <>
                <div className="tags-bar">
                  <Tag size={14} className="tag-icon" />
                  {(activePage.tags || []).map((tag) => (
                    <span key={tag} className="tag-chip">
                      {tag}
                      <button onClick={() => removeTag(tag)}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    className="tag-input"
                    placeholder="+ Thêm tag (Enter)..."
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={addTag}
                  />

                  <span className="ed-reading-meta" title="Số từ và thời gian đọc ước tính">
                    • {pageStats.wordCount.toLocaleString('vi-VN')} từ
                    {pageStats.readingMinutes > 0
                      ? ` • Đọc: ${pageStats.readingMinutes} phút`
                      : ''}
                  </span>

                  {/* Phân loại Object Type & Mảng cuộc sống (Capacities style) */}
                  <div className="page-pkm-controls">
                    <select
                      className="task-mini-select"
                      value={activePage.entityType || 'doc'}
                      onChange={(e) =>
                        activePage.id &&
                        void db.pages.update(activePage.id, {
                          entityType: e.target.value as EntityType,
                          updatedAt: Date.now(),
                        })
                      }
                      title="Loại đối tượng tri thức (Object Type)"
                    >
                      {(Object.keys(ENTITY_TYPE_META) as EntityType[]).map((et) => (
                        <option key={et} value={et}>
                          {ENTITY_TYPE_META[et].icon} {ENTITY_TYPE_META[et].label}
                        </option>
                      ))}
                    </select>

                    <select
                      className="task-mini-select"
                      value={activePage.areaId ? String(activePage.areaId) : ''}
                      onChange={(e) =>
                        activePage.id &&
                        void db.pages.update(activePage.id, {
                          areaId: e.target.value ? Number(e.target.value) : null,
                          updatedAt: Date.now(),
                        })
                      }
                      title="Gắn vào Mảng cuộc sống"
                    >
                      <option value="">Mảng...</option>
                      {lifeAreas.map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.icon} {a.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className={`page-backlinks-toggle ${
                        activePageBacklinks.length > 0 ? 'has-links' : ''
                      }`}
                      onClick={() => setShowBacklinks((v) => !v)}
                      title="Xem các Nhật ký, Công việc hoặc Trang khác đang nhắc tới trang này"
                    >
                      <Link2 size={12} /> {activePageBacklinks.length} Backlinks
                    </button>
                  </div>
                </div>

                {activePage.id && (
                  <PageAiAssistant
                    pageId={activePage.id}
                    pageTitle={titleDraft || activePage.title}
                    pageSummary={summaryDraft}
                    pageTags={activePage.tags || []}
                    pageContentText={activePagePlainText}
                    onApplySummary={(nextSummary) => {
                      setSummaryDraft(nextSummary);
                      if (activePage.id) {
                        void db.pages.update(activePage.id, {
                          summary: nextSummary,
                          updatedAt: Date.now(),
                        });
                      }
                    }}
                    onAddTags={(newTags) => {
                      if (!activePage.id) return;
                      const current = activePage.tags || [];
                      const merged = Array.from(new Set([...current, ...newTags]));
                      void db.pages.update(activePage.id, {
                        tags: merged,
                        updatedAt: Date.now(),
                      });
                    }}
                    onOpenSettings={() => setSettingsOpen(true)}
                  />
                )}

                {/* Dòng tóm tắt ngắn hỗ trợ gõ [[Tên]] để nối chéo tài liệu */}
                <div className="page-summary-row">
                  <input
                    type="text"
                    className="page-summary-input"
                    value={summaryDraft}
                    onChange={(e) => setSummaryDraft(e.target.value)}
                    onBlur={() => {
                      if (activePage.id) {
                        void db.pages.update(activePage.id, {
                          summary: summaryDraft.trim(),
                          updatedAt: Date.now(),
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    placeholder="Ghi chú ngắn / gõ [[Tên]] để tạo liên kết chéo với tài liệu, mục tiêu, CRM hoặc bảng trắng..."
                  />
                  <WikiLinksBar
                    text={`${summaryDraft} ${activePagePlainText}`}
                    onJumpTarget={handleJumpTarget}
                    onCreatePageFromLink={(title) => void handleCreatePageFromLink(title)}
                    compact
                  />
                </div>

                {showBacklinks && (
                  <div className="page-backlinks-drawer">
                    {activePageBacklinks.length === 0 ? (
                      <span className="muted-hint" style={{ fontSize: 12 }}>
                        Chưa có nơi nào nhắc đến <code>[[{activePage.title}]]</code>. Hãy thử gõ <code>[[{activePage.title}]]</code> trong Nhật ký hoặc Ghi chú nhanh.
                      </span>
                    ) : (
                      activePageBacklinks.map((ref) => (
                        <button
                          key={ref.sourceId}
                          type="button"
                          className="backlink-ref-item"
                          onClick={() => {
                            if (ref.sourceKind === 'journal') setActiveView('journal');
                            else if (ref.sourceKind === 'task') setActiveView('tasks');
                            else if (ref.sourceKind === 'quickNote') setActiveView('dashboard');
                            else if (ref.sourceKind === 'page' && ref.pageId) {
                              setActiveId(ref.pageId);
                              setActiveView('page');
                            }
                          }}
                        >
                          <strong>{ref.sourceLabel}</strong>
                          <span>{ref.snippet}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                </>
                )}
              </div>

              <Editor
                key={`${activePage.id}-${activeView}`}
                page={activePage}
                pageTitle={titleDraft || activePage.title}
                linkTargets={allLinkTargets}
                onSaveDoc={saveTiptapDocForPage}
                onSaveEncryptedDoc={saveEncryptedDocForPage}
                onToggleLock={toggleLockForPage}
                onDetachLegacyGoogleDoc={detachLegacyGoogleDoc}
                onStatsChange={setPageStats}
                theme={theme}
              />
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <p>Chưa có trang tài liệu nào được chọn.</p>
            <button className="new-page-btn" onClick={() => createPage(null)}>
              <Plus size={16} /> Tạo trang đầu tiên
            </button>
          </div>
        )}
      </main>
      <FloatingFocusBar theme={theme} />
      <AiChatDrawer
        isOpen={aiChatOpen}
        onToggle={() => setAiChatOpen((v) => !v)}
        onClose={() => setAiChatOpen(false)}
        onOpenSettings={() => {
          setAiChatOpen(false);
          setSettingsOpen(true);
        }}
        contextLabel={
          activeView === 'page' && activePage
            ? `Tài liệu: ${titleDraft || activePage.title}`
            : undefined
        }
        contextText={
          activeView === 'page' && activePage
            ? [
                `Tiêu đề: ${titleDraft || activePage.title}`,
                summaryDraft ? `Tóm tắt: ${summaryDraft}` : '',
                activePage.tags?.length
                  ? `Tags: ${activePage.tags.join(', ')}`
                  : '',
                activePagePlainText
                  ? `Nội dung tài liệu (trích gọn):\n${activePagePlainText.slice(0, 3500)}`
                  : '',
              ]
                .filter(Boolean)
                .join('\n')
            : undefined
        }
        isMobile={isMobile}
      />
      <QuickCaptureModal
        isOpen={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        onQuickJournal={isMobile ? () => setActiveView('journal') : undefined}
        onQuickNewPage={isMobile ? () => void createPage(null) : undefined}
      />

      {isMobile && (
        <>
          <MobileBottomNav
            activeView={activeView}
            moreOpen={mobileMoreOpen}
            onNavigate={(view) => {
              setMobileMoreOpen(false);
              setActiveView(view);
            }}
            onOpenQuickCapture={() => {
              setMobileMoreOpen(false);
              setQuickCaptureOpen(true);
            }}
            onToggleMore={() => setMobileMoreOpen((v) => !v)}
          />

          <MobileMoreSheet
            isOpen={mobileMoreOpen}
            activeView={activeView}
            activePageId={activeId}
            pages={pages ?? []}
            onClose={() => setMobileMoreOpen(false)}
            onNavigate={(view) => setActiveView(view)}
            onOpenPage={(pageId) => {
              setActiveId(pageId);
              setActiveView('page');
            }}
            onCreatePage={() => void createPage(null)}
            onDeletePage={(e, id) => void deletePage(e, id)}
            onOpenFocus={() => setDockOpen(true)}
          />

          <MobileSearchSheet
            isOpen={mobileSearchOpen}
            pages={pages ?? []}
            tasks={tasks}
            people={people}
            onClose={() => setMobileSearchOpen(false)}
            onOpenPage={(pageId) => {
              setActiveId(pageId);
              setActiveView('page');
            }}
            onNavigate={(view) => setActiveView(view)}
          />
        </>
      )}

      {settingsOpen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 9900 }}
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="event-modal settings-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Settings size={16} />
                Cài đặt &amp; Đồng bộ
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(false)}
                title="Đóng (Esc)"
              >
                <X size={16} />
              </button>
            </div>

            <div className="settings-modal-stack">
              <div className="settings-section-label">Hồ sơ &amp; Thống kê</div>
              <div className="sidebar-profile-card">
                <div
                  className="sidebar-profile-top"
                  onClick={() => {
                    setActiveView('profile');
                    setSettingsOpen(false);
                  }}
                  title="Mở Hồ sơ & Két sắt"
                >
                  <div className="sidebar-avatar">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                  <div className="sidebar-profile-info">
                    <div className="sidebar-profile-name">{displayName}</div>
                    <div className="sidebar-profile-sub">
                      {pages?.length ?? 0} trang tài liệu
                    </div>
                  </div>
                </div>

                <div className="sidebar-profile-stats">
                  <div className="profile-stat-item">
                    <span className="profile-stat-num coral">
                      <Flame size={12} /> {overallStreak}
                    </span>
                    <span className="profile-stat-label">ngày liền</span>
                  </div>
                  <div className="profile-stat-divider" />
                  <div className="profile-stat-item">
                    <span className="profile-stat-num">{journals.length}</span>
                    <span className="profile-stat-label">nhật ký</span>
                  </div>
                </div>
              </div>

              <div className="settings-section-label">Đồng bộ Firebase Cloud</div>
              <div className="cloud-sync-box">
                {cloudUser ? (
                  <>
                    <div className="cloud-sync-row">
                      <span className={`sync-dot ${syncStatus.state}`} />
                      <span className="cloud-sync-msg">{syncStatus.message}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={handleGoogleLogout}
                        title="Đăng xuất đồng bộ Cloud"
                      >
                        <LogOut size={13} />
                      </button>
                    </div>
                    <div className="cloud-sync-email">{cloudUser.email}</div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="footer-btn full-width"
                    onClick={handleGoogleLogin}
                    disabled={!isFirebaseConfigured}
                    title={
                      isFirebaseConfigured
                        ? 'Đăng nhập Google để tự động đồng bộ giữa các thiết bị'
                        : 'Cần cấu hình .env.local để bật Firebase'
                    }
                  >
                    <Cloud size={13} />
                    {isFirebaseConfigured
                      ? 'Đăng nhập Google (Auto Sync)'
                      : 'Chưa cấu hình Firebase'}
                  </button>
                )}
              </div>

              <div className="settings-section-label">Trợ lý AI (Groq · Cloudflare AI · Gemini)</div>
              <AiSettingsWidget />

              <div className="settings-section-label">Google Drive Backup &amp; Kho tệp</div>
              <DriveSyncWidget />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
