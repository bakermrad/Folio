import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Brain,
  Folder as FolderIcon,
  Home,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from './api';
import { setSoundEffectsEnabled } from './utils/sounds';
import { loadStudyState, saveStudyState, clearStudyState } from './utils/studyProgress';
import { CommandPalette } from './components/CommandPalette';
import { PomodoroPill } from './components/PomodoroPill';
import { ConfirmDialog, ToastHost, type ConfirmState, type ToastItem } from './components/ui';
import type {
  Card,
  DashboardData,
  Folder,
  StudyGuide,
  StudyMode,
  StudySet,
  User,
  UserSettings,
} from './types';
import { DashboardView } from './components/DashboardView';
import { LibraryView } from './components/LibraryView';
import { FoldersView } from './components/FoldersView';
import { SmartNotesView } from './components/SmartNotesView';
import { SettingsView } from './components/SettingsView';
import { SetDetailView } from './components/SetDetailView';
import { SetEditorView } from './components/SetEditorView';
import { AuthModal } from './components/AuthModal';
import { FlashcardsMode } from './components/study/FlashcardsMode';
import { LearnMode } from './components/study/LearnMode';
import { TestMode } from './components/study/TestMode';
import { MatchMode } from './components/study/MatchMode';
import { BlastMode } from './components/study/BlastMode';
import { WriteMode } from './components/study/WriteMode';
import { DiagramMode } from './components/study/DiagramMode';

type Route =
  | { view: 'dashboard' }
  | { view: 'library' }
  | { view: 'folders' }
  | { view: 'guides' }
  | { view: 'settings' }
  | { view: 'set'; setId: string; shareSlug?: string | null }
  | { view: 'editor'; setId?: string | null; importFile?: { name: string; content: string } | null }
  | { view: 'due' }
  | { view: 'study'; set: StudySet; cards: Card[]; mode: StudyMode; starredOnly?: boolean };

function routeToHash(r: Route): string {
  switch (r.view) {
    case 'dashboard':
      return '#/dashboard';
    case 'library':
      return '#/library';
    case 'folders':
      return '#/folders';
    case 'guides':
      return '#/guides';
    case 'settings':
      return '#/settings';
    case 'due':
      return '#/due';
    case 'set':
      return `#/set/${encodeURIComponent(r.setId)}`;
    case 'editor':
      return r.setId ? `#/editor/${encodeURIComponent(r.setId)}` : '#/editor';
    case 'study':
      return `#/study/${encodeURIComponent(r.set.id)}/${encodeURIComponent(r.mode)}${
        r.starredOnly ? '?starred=1' : ''
      }`;
  }
}

function getRouteKey(r: Route): string {
  switch (r.view) {
    case 'set':
      return `set:${r.setId}`;
    case 'editor':
      return `editor:${r.setId || 'new'}`;
    case 'study':
      return `study:${r.set.id}:${r.mode}:${r.starredOnly ? 'starred' : 'all'}`;
    default:
      return r.view;
  }
}

const VALID_MODES = new Set<StudyMode>(['flashcards', 'learn', 'test', 'match', 'blast', 'write', 'diagram']);

export function App() {
  const [route, setRouteState] = useState<Route>({ view: 'dashboard' });
  const [user, setUser] = useState<User | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSearchPalette, setShowSearchPalette] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [drillWeakCards, setDrillWeakCards] = useState<Card[] | null>(() =>
    loadStudyState<Card[]>('weak_drill_cards')
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const setRoute = useCallback((next: Route) => {
    setRouteState(next);
    const targetHash = routeToHash(next);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, []);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [sets, setSets] = useState<StudySet[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [guides, setGuides] = useState<StudyGuide[]>([]);
  const [dueCards, setDueCards] = useState<Card[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [settings, setSettings] = useState<UserSettings>({
    theme: 'light',
    daily_goal: 20,
    smart_grading: 1,
    sound_effects: 1,
    tts_rate: 1.0,
    ai_api_url: '',
    ai_api_key: '',
    ai_model: '',
  });

  const applyTheme = useCallback((theme: 'light' | 'dark') => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('folio_theme', theme);
    } catch {}
  }, []);

  const loadAll = useCallback(async () => {
    const auth = await api.authMe();
    setAuthRequired(auth.authRequired);
    setUser(auth.user);
    if (!auth.authenticated) {
      const hasShareParam = new URLSearchParams(window.location.search).has('share');
      if (!hasShareParam) setShowAuthModal(true);
      return;
    }

    const [dash, setList, folderList, guideList, dueList, userSettings] = await Promise.all([
      api.dashboard(),
      api.listSets(),
      api.listFolders(),
      api.listGuides(),
      api.getDueCards(),
      api.getSettings(),
    ]);
    setDashboard(dash);
    setSets(setList);
    setFolders(folderList);
    setGuides(guideList);
    setDueCards(dueList);
    setSettings(userSettings);
    applyTheme(userSettings.theme);
    setSoundEffectsEnabled(userSettings.sound_effects !== 0);
  }, [applyTheme]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearchPalette((v) => !v);
      } else if (e.key === 'Escape') {
        setShowSearchPalette(false);
        setConfirmState(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLaunchMode = useCallback(
    async (setId: string, mode: StudyMode, starredOnly = false, sharedSet?: StudySet) => {
      try {
        const fullSet = sharedSet || (await api.getSet(setId));
        const allCards = fullSet.cards || [];
        const filtered = starredOnly ? allCards.filter((c) => c.starred) : allCards;
        setRoute({ view: 'study', set: fullSet, cards: filtered.length > 0 ? filtered : allCards, mode, starredOnly });
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to launch study mode', 'error');
      }
    },
    [notify, setRoute]
  );

  const handleStartDueReview = useCallback(async () => {
    try {
      clearStudyState('weak_drill_cards');
      setDrillWeakCards(null);
      const freshDue = await api.getDueCards();
      setDueCards(freshDue);
      setRoute({ view: 'due' });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load due cards', 'error');
    }
  }, [notify, setRoute]);

  const restoreRouteFromHash = useCallback(async () => {
    const rawHash = window.location.hash || '';
    if (!rawHash.startsWith('#/')) return;
    const [pathPart, queryPart] = rawHash.slice(2).split('?');
    const parts = pathPart.split('/').filter(Boolean);
    const first = parts[0];

    if (first === 'dashboard') setRouteState({ view: 'dashboard' });
    else if (first === 'library') setRouteState({ view: 'library' });
    else if (first === 'folders') setRouteState({ view: 'folders' });
    else if (first === 'guides') setRouteState({ view: 'guides' });
    else if (first === 'settings') setRouteState({ view: 'settings' });
    else if (first === 'due') setRouteState({ view: 'due' });
    else if (first === 'editor') {
      setRouteState({ view: 'editor', setId: parts[1] ? decodeURIComponent(parts[1]) : null });
    } else if (first === 'set' && parts[1]) {
      setRouteState({ view: 'set', setId: decodeURIComponent(parts[1]) });
    } else if (first === 'study' && parts[1] && parts[2]) {
      const setId = decodeURIComponent(parts[1]);
      const mode = decodeURIComponent(parts[2]) as StudyMode;
      const starredOnly = new URLSearchParams(queryPart || '').get('starred') === '1';
      if (VALID_MODES.has(mode)) {
        try {
          const fullSet = await api.getSet(setId);
          const allCards = fullSet.cards || [];
          const filtered = starredOnly ? allCards.filter((c) => c.starred) : allCards;
          setRouteState({
            view: 'study',
            set: fullSet,
            cards: filtered.length > 0 ? filtered : allCards,
            mode,
            starredOnly,
          });
        } catch {
          setRouteState({ view: 'dashboard' });
        }
      }
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareSlug = params.get('share');
    if (shareSlug) {
      api
        .getSharedSet(shareSlug)
        .then((s) => {
          setRoute({ view: 'set', setId: s.id, shareSlug });
        })
        .catch(() => {
          notify('Shared study set not found', 'error');
        });
    } else {
      void restoreRouteFromHash();
    }
    void loadAll();
  }, [loadAll, notify, restoreRouteFromHash, setRoute]);

  useEffect(() => {
    const onHashChange = () => void restoreRouteFromHash();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [restoreRouteFromHash]);

  async function handleToggleTheme() {
    const nextTheme: 'light' | 'dark' = settings.theme === 'dark' ? 'light' : 'dark';
    const next = { ...settings, theme: nextTheme };
    setSettings(next);
    applyTheme(nextTheme);
    await api.saveSettings(next).catch(() => {});
  }

  async function handleToggleSound() {
    const nextSound = settings.sound_effects ? 0 : 1;
    const next = { ...settings, sound_effects: nextSound };
    setSettings(next);
    setSoundEffectsEnabled(Boolean(nextSound));
    await api.saveSettings(next).catch(() => {});
  }

  function handleDeleteSet(id: string) {
    const target = sets.find((s) => s.id === id);
    setConfirmState({
      title: 'Delete Study Set?',
      message: `Permanently delete "${target?.title || 'this study set'}" and all of its cards? This cannot be undone.`,
      confirmLabel: 'Delete Set',
      destructive: true,
      onConfirm: async () => {
        try {
          await api.deleteSet(id);
          notify('Study set deleted', 'info');
          await loadAll();
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to delete set', 'error');
        }
      },
    });
  }

  async function handleDuplicateSet(id: string) {
    try {
      const res = await api.duplicateSet(id);
      await loadAll();
      notify('Study set cloned', 'success');
      setRoute({ view: 'set', setId: res.id });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to clone set', 'error');
    }
  }

  const inStudyStage = route.view === 'study' || route.view === 'due';
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
  const shortcutLabel = isMac ? '⌘K' : 'Ctrl K';

  const navItems = [
    { key: 'dashboard', label: 'Studio Home', icon: Home },
    { key: 'due', label: 'Due Review', icon: Brain, badge: dashboard?.dueCount || 0 },
    { key: 'library', label: 'Library', icon: BookOpen, badge: sets.length },
    { key: 'folders', label: 'Folders', icon: FolderIcon },
    { key: 'guides', label: 'Smart Notes', icon: Sparkles },
    { key: 'settings', label: 'Settings', icon: Settings },
  ] as const;

  const studyStageTitle =
    route.view === 'study'
      ? route.set.title
      : drillWeakCards
      ? 'Weak Cards Drill'
      : 'Spaced Repetition Due Queue';

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--ink)]">
      {/* Sidebar Rail (hidden in focused study mode) */}
      {!inStudyStage && (
        <>
          {sidebarOpen && (
            <div
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs lg:hidden animate-apple-backdrop"
            />
          )}
          <aside
            className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] flex flex-col justify-between p-4 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] no-print ${
              sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
            }`}
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between px-2 pt-1">
                <button
                  onClick={() => {
                    setRoute({ view: 'dashboard' });
                    setSidebarOpen(false);
                  }}
                  className="flex items-center gap-2.5 cursor-pointer apple-press"
                >
                  <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center font-editorial text-2xl shadow-sm">
                    F
                  </div>
                  <div className="text-left">
                    <div className="font-editorial text-2xl leading-none text-[var(--ink)]">Folio</div>
                    <div className="text-[10px] uppercase tracking-widest text-[var(--ink-muted)] font-semibold">
                      Study Studio
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close menu"
                  className="lg:hidden p-1.5 rounded-lg hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={() => {
                  setRoute({ view: 'editor', setId: null });
                  setSidebarOpen(false);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white py-2.5 px-4 text-sm font-semibold shadow-sm cursor-pointer apple-press"
              >
                <Plus className="w-4 h-4" />
                <span>Create Set</span>
              </button>

              <button
                onClick={() => {
                  setSidebarOpen(false);
                  setShowSearchPalette(true);
                }}
                className="w-full flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--ink-muted)] cursor-pointer apple-press"
              >
                <span className="inline-flex items-center gap-2">
                  <Search className="w-3.5 h-3.5" />
                  <span>Search sets &amp; cards</span>
                </span>
                <kbd className="rounded-md bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 font-mono-num text-[10px]">
                  {shortcutLabel}
                </kbd>
              </button>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    route.view === item.key ||
                    (item.key === 'library' && (route.view === 'set' || route.view === 'editor'));
                  return (
                    <button
                      key={item.key}
                      onClick={() => {
                        setSidebarOpen(false);
                        if (item.key === 'due') void handleStartDueReview();
                        else {
                          if (item.key === 'library') setSelectedFolderId('');
                          setRoute({ view: item.key } as Route);
                        }
                      }}
                      className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium cursor-pointer apple-press ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {'badge' in item && item.badge > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-mono-num font-semibold ${
                            item.key === 'due'
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--surface-muted)] text-[var(--ink-muted)]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-3 border-t border-[var(--border)] pt-4">
              <div className="flex items-center justify-between px-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--ink)] truncate">
                    {user?.displayName || 'Scholar'}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">Self-Hosted Unlimited</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void handleToggleSound()}
                    title={settings.sound_effects ? 'Mute answer audio notes' : 'Enable answer audio notes'}
                    aria-label="Toggle answer audio notes"
                    className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
                  >
                    {settings.sound_effects ? (
                      <Volume2 className="w-4 h-4 text-[var(--sage)]" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[var(--ink-muted)]" />
                    )}
                  </button>
                  <button
                    onClick={() => void handleToggleTheme()}
                    title="Toggle Light / Dark theme"
                    aria-label="Toggle theme"
                    className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
                  >
                    {settings.theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-[var(--amber)]" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        {!inStudyStage && (
          <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border)] apple-glass px-4 py-3 no-print">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] apple-press"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-editorial text-2xl">Folio</span>
            <button
              onClick={() => void handleToggleTheme()}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] apple-press"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4 text-[var(--amber)]" /> : <Moon className="w-4 h-4" />}
            </button>
          </header>
        )}

        {/* Study Stage Unified Glass Studio Bar */}
        {inStudyStage && (
          <header className="sticky top-0 z-20 border-b border-[var(--border)] apple-glass no-print">
            <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center font-editorial text-lg shrink-0">
                  F
                </div>
                <span className="text-sm font-semibold text-[var(--ink)] truncate">{studyStageTitle}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <PomodoroPill />
                <button
                  onClick={() => void handleToggleSound()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
                >
                  {settings.sound_effects ? (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--sage)]" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  )}
                  <span className="hidden sm:inline">{settings.sound_effects ? 'Sound: On' : 'Muted'}</span>
                </button>
                <button
                  onClick={() => void handleToggleTheme()}
                  aria-label="Toggle theme"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs font-semibold cursor-pointer apple-press"
                >
                  {settings.theme === 'dark' ? (
                    <Sun className="w-3.5 h-3.5 text-[var(--amber)]" />
                  ) : (
                    <Moon className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </header>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 md:py-9">
          <div key={getRouteKey(route)} className="animate-apple-view">
            {route.view === 'dashboard' && (
              <DashboardView
                data={dashboard}
                sets={sets}
                onOpenSet={(id) => setRoute({ view: 'set', setId: id })}
                onLaunchMode={(id, mode) => void handleLaunchMode(id, mode)}
                onStartDueReview={() => {
                  setDrillWeakCards(null);
                  void handleStartDueReview();
                }}
                onDrillWeakCards={(weak) => {
                  saveStudyState('weak_drill_cards', weak);
                  setDrillWeakCards(weak);
                  setRoute({ view: 'due' });
                }}
                onCreateSet={() => setRoute({ view: 'editor', setId: null })}
                onOpenSmartNotes={() => setRoute({ view: 'guides' })}
              />
            )}

            {route.view === 'library' && (
              <LibraryView
                sets={sets}
                folders={folders}
                selectedFolderId={selectedFolderId}
                onSelectFolder={(fid) => setSelectedFolderId(fid)}
                onOpenSet={(id) => setRoute({ view: 'set', setId: id })}
                onEditSet={(id) => setRoute({ view: 'editor', setId: id })}
                onDuplicateSet={handleDuplicateSet}
                onDeleteSet={handleDeleteSet}
                onCreateSet={() => setRoute({ view: 'editor', setId: null })}
                onImportFile={(file) => setRoute({ view: 'editor', setId: null, importFile: file })}
              />
            )}

            {route.view === 'folders' && (
              <FoldersView
                folders={folders}
                onCreateFolder={async (p) => {
                  try {
                    await api.createFolder(p);
                    notify('Folder created', 'success');
                    await loadAll();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed to create folder', 'error');
                  }
                }}
                onUpdateFolder={async (id, p) => {
                  try {
                    await api.updateFolder(id, p);
                    notify('Folder updated', 'success');
                    await loadAll();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed to update folder', 'error');
                  }
                }}
                onDeleteFolder={async (id) => {
                  const target = folders.find((f) => f.id === id);
                  setConfirmState({
                    title: 'Delete Folder?',
                    message: `Delete "${target?.name || 'this folder'}"? Study sets inside will remain in your Library.`,
                    confirmLabel: 'Delete Folder',
                    destructive: true,
                    onConfirm: async () => {
                      try {
                        await api.deleteFolder(id);
                        notify('Folder deleted', 'info');
                        await loadAll();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Failed to delete folder', 'error');
                      }
                    },
                  });
                }}
                onOpenFolderInLibrary={(fid) => {
                  setSelectedFolderId(fid);
                  setRoute({ view: 'library' });
                }}
              />
            )}

            {route.view === 'guides' && (
              <SmartNotesView
                guides={guides}
                onRefresh={loadAll}
                onOpenSet={(setId) => setRoute({ view: 'set', setId })}
                onConfirm={(title, message, onConfirm) =>
                  setConfirmState({ title, message, confirmLabel: 'Delete', destructive: true, onConfirm })
                }
              />
            )}

            {route.view === 'settings' && (
              <SettingsView
                settings={settings}
                user={user}
                authRequired={authRequired}
                onPreviewTheme={applyTheme}
                onSave={async (next) => {
                  await api.saveSettings(next);
                  setSettings(next);
                  applyTheme(next.theme);
                  setSoundEffectsEnabled(next.sound_effects !== 0);
                }}
                onRestored={loadAll}
                onLogout={async () => {
                  await api.logout();
                  await loadAll();
                }}
                onOpenAuthModal={() => setShowAuthModal(true)}
                onNotify={notify}
              />
            )}

            {route.view === 'set' && (
              <SetDetailView
                key={`${route.setId}:${route.shareSlug || ''}`}
                setId={route.setId}
                shareSlug={route.shareSlug}
                canManage={!authRequired || Boolean(user)}
                ttsRate={settings.tts_rate}
                onBack={() => setRoute({ view: 'library' })}
                onEdit={(id) => setRoute({ view: 'editor', setId: id })}
                onDuplicate={handleDuplicateSet}
                onLaunchMode={(id, mode, starred, sharedSet) => void handleLaunchMode(id, mode, starred, sharedSet)}
                onNotify={notify}
                onConfirm={(title, message, onConfirm) =>
                  setConfirmState({ title, message, confirmLabel: 'Confirm', destructive: true, onConfirm })
                }
              />
            )}

            {route.view === 'editor' && (
              <SetEditorView
                key={route.setId || (route.importFile ? `import:${route.importFile.name}` : 'new')}
                editSetId={route.setId}
                initialImportFile={route.importFile || null}
                folders={folders}
                onCancel={() =>
                  route.setId ? setRoute({ view: 'set', setId: route.setId }) : setRoute({ view: 'library' })
                }
                onSaved={async (savedId) => {
                  await loadAll();
                  notify('Study set saved', 'success');
                  setRoute({ view: 'set', setId: savedId });
                }}
              />
            )}

            {route.view === 'due' && (
              <LearnMode
                key={drillWeakCards ? 'weak-drill' : 'due-queue'}
                set={{
                  id: (drillWeakCards || dueCards)[0]?.set_id || 'due',
                  userId: user?.id || 'local',
                  authorName: user?.displayName || 'Scholar',
                  title: drillWeakCards ? 'Weak Cards Drill' : 'Spaced Repetition Due Queue',
                  description: drillWeakCards
                    ? 'Focused practice on your most missed terms'
                    : 'Cards due across all your study sets',
                  termLang: (drillWeakCards || dueCards)[0]?.term_lang || 'en-US',
                  defLang: (drillWeakCards || dueCards)[0]?.def_lang || 'en-US',
                  tags: [],
                  diagramImage: '',
                  shareSlug: '',
                  isPublic: true,
                  createdAt: '',
                  updatedAt: '',
                }}
                cards={drillWeakCards || dueCards}
                smartGrading={Boolean(settings.smart_grading)}
                ttsRate={settings.tts_rate}
                isDueQueue
                onExit={() => {
                  clearStudyState('weak_drill_cards');
                  setDrillWeakCards(null);
                  setRoute({ view: 'dashboard' });
                }}
                onProgressUpdated={() => void loadAll()}
              />
            )}

            {route.view === 'study' && (
              <>
                {route.mode === 'flashcards' && (
                  <FlashcardsMode
                    set={route.set}
                    cards={route.cards}
                    ttsRate={settings.tts_rate}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
                {route.mode === 'learn' && (
                  <LearnMode
                    set={route.set}
                    cards={route.cards}
                    smartGrading={Boolean(settings.smart_grading)}
                    ttsRate={settings.tts_rate}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
                {route.mode === 'test' && (
                  <TestMode
                    set={route.set}
                    cards={route.cards}
                    smartGrading={Boolean(settings.smart_grading)}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
                {route.mode === 'match' && (
                  <MatchMode
                    set={route.set}
                    cards={route.cards}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
                {route.mode === 'blast' && (
                  <BlastMode
                    set={route.set}
                    cards={route.cards}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
                {route.mode === 'write' && (
                  <WriteMode
                    set={route.set}
                    cards={route.cards}
                    smartGrading={Boolean(settings.smart_grading)}
                    ttsRate={settings.tts_rate}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
                {route.mode === 'diagram' && (
                  <DiagramMode
                    set={route.set}
                    cards={route.cards}
                    onExit={() => setRoute({ view: 'set', setId: route.set.id })}
                    onProgressUpdated={() => void loadAll()}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <CommandPalette
        open={showSearchPalette}
        onClose={() => setShowSearchPalette(false)}
        onOpenSet={(setId) => setRoute({ view: 'set', setId })}
        onCreateSet={() => setRoute({ view: 'editor', setId: null })}
        onStartDue={() => {
          setDrillWeakCards(null);
          void handleStartDueReview();
        }}
        onOpenSmartNotes={() => setRoute({ view: 'guides' })}
      />

      {showAuthModal && (
        <AuthModal
          canClose={!authRequired || Boolean(user)}
          onClose={() => setShowAuthModal(false)}
          onAuthed={() => {
            setShowAuthModal(false);
            void loadAll();
          }}
        />
      )}

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
export default App;
