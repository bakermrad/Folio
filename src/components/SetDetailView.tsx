import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  Gamepad2,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Star,
  Trophy,
  Volume2,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import type { Card, StudyMode, StudySet } from '../types';
import { RichText } from '../utils/renderRichText';
import { playAudioUrl, speakText } from '../utils/tts';

interface Props {
  setId: string;
  shareSlug?: string | null;
  canManage?: boolean;
  ttsRate: number;
  onBack: () => void;
  onEdit: (setId: string) => void;
  onDuplicate: (setId: string) => Promise<void>;
  onLaunchMode: (setId: string, mode: StudyMode, starredOnly?: boolean, sharedSet?: StudySet) => void;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onConfirm?: (title: string, message: string, onConfirm: () => Promise<void>) => void;
}

export function SetDetailView({
  setId,
  shareSlug,
  canManage = true,
  ttsRate,
  onBack,
  onEdit,
  onDuplicate,
  onLaunchMode,
  onNotify,
  onConfirm,
}: Props) {
  const [set, setSet] = useState<StudySet | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'starred' | 'learning' | 'mastered'>('all');
  const [search, setSearch] = useState('');
  const [starredOnlyStudy, setStarredOnlyStudy] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [quickTerm, setQuickTerm] = useState('');
  const [quickDef, setQuickDef] = useState('');
  const [quickHint, setQuickHint] = useState('');
  const [addingQuick, setAddingQuick] = useState(false);
  const [leaderboard, setLeaderboard] = useState<{
    matchTop: { duration_ms: number; display_name: string }[];
    blastTop: { score: number; display_name: string }[];
  }>({ matchTop: [], blastTop: [] });

  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      if (shareSlug && !canManage) {
        const s = await api.getSharedSet(shareSlug);
        setSet(s);
        setLeaderboard({ matchTop: [], blastTop: [] });
      } else {
        const [s, lb] = await Promise.all([api.getSet(setId), api.getLeaderboard(setId)]);
        setSet(s);
        setLeaderboard(lb);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load study set');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [setId, shareSlug, canManage]);

  const cards = set?.cards || [];
  const starredCount = cards.filter((c) => c.starred).length;
  const masteredCount = cards.filter((c) => (c.box || 0) === 3).length;
  const learningCount = cards.filter((c) => (c.box || 0) > 0 && (c.box || 0) < 3).length;
  const pinnedCards = useMemo(() => cards.filter((c) => c.diagram_x != null && c.diagram_y != null), [cards]);
  const hasDiagram = Boolean(set?.diagramImage && pinnedCards.length > 0);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (filterTab === 'starred' && !c.starred) return false;
      if (filterTab === 'learning' && (c.box || 0) >= 3) return false;
      if (filterTab === 'mastered' && (c.box || 0) !== 3) return false;
      if (!q) return true;
      return (
        c.term.toLowerCase().includes(q) ||
        c.definition.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q)
      );
    });
  }, [cards, filterTab, search]);

  async function handleStar(card: Card) {
    if (!canManage) return;
    const next = !card.starred;
    setSet((prev) =>
      prev
        ? {
            ...prev,
            cards: prev.cards?.map((c) => (c.id === card.id ? { ...c, starred: next ? 1 : 0 } : c)),
          }
        : prev
    );
    try {
      await api.toggleStar(card.id, setId, next);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to update star', 'error');
      void load();
    }
  }

  async function doResetProgress() {
    await api.resetProgress(setId);
    onNotify?.('Progress reset for this set', 'info');
    await load();
  }

  function handleResetProgress() {
    if (onConfirm) {
      onConfirm(
        'Reset Set Progress?',
        'Clear all spaced-repetition intervals and mastery levels for cards in this set?',
        doResetProgress
      );
    } else {
      void doResetProgress();
    }
  }

  function handleCopyShare() {
    if (!set?.shareSlug) return;
    const url = `${window.location.origin}/?share=${encodeURIComponent(set.shareSlug)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedShare(true);
    onNotify?.('Share link copied to clipboard', 'success');
    setTimeout(() => setCopiedShare(false), 2000);
  }

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[var(--ink-muted)]">Loading study set...</div>
    );
  }

  if (loadError || !set) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <p className="text-sm text-[var(--danger)]">{loadError || 'Study set not found'}</p>
        <button
          onClick={onBack}
          className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
        >
          Back to Library
        </button>
      </div>
    );
  }

  const modeCards: Array<{
    mode: StudyMode;
    label: string;
    desc: string;
    icon: React.ReactNode;
    accent: string;
    disabled?: boolean;
  }> = [
    {
      mode: 'flashcards',
      label: 'Flashcards',
      desc: '3D flip, TTS audio & shortcuts',
      icon: <Layers className="w-5 h-5" />,
      accent: 'text-[var(--accent)] bg-[var(--accent-soft)]',
    },
    {
      mode: 'learn',
      label: 'Learn',
      desc: 'Adaptive SM-2 mastery path',
      icon: <Brain className="w-5 h-5" />,
      accent: 'text-[var(--sage)] bg-[var(--sage-soft)]',
    },
    {
      mode: 'test',
      label: 'Test',
      desc: 'Custom quiz & instant grade',
      icon: <ClipboardList className="w-5 h-5" />,
      accent: 'text-[var(--amber)] bg-[var(--amber-soft)]',
    },
    {
      mode: 'match',
      label: 'Match',
      desc: 'Beat the clock tile pairing',
      icon: <Gamepad2 className="w-5 h-5" />,
      accent: 'text-sky-600 bg-sky-500/10',
      disabled: cards.length < 2,
    },
    {
      mode: 'blast',
      label: 'Blast',
      desc: 'Fast-paced recall arcade',
      icon: <Zap className="w-5 h-5" />,
      accent: 'text-violet-600 bg-violet-500/10',
      disabled: cards.length < 2,
    },
    {
      mode: 'write',
      label: 'Write',
      desc: 'Focused typing & dictation',
      icon: <Keyboard className="w-5 h-5" />,
      accent: 'text-teal-600 bg-teal-500/10',
    },
    {
      mode: 'diagram',
      label: 'Diagram',
      desc: hasDiagram ? 'Pin-point image occlusion' : 'Add pins in editor',
      icon: <ImageIcon className="w-5 h-5" />,
      accent: 'text-[var(--amber)] bg-[var(--amber-soft)]',
      disabled: !hasDiagram,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Library</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <button
                onClick={() => onEdit(set.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                onClick={() => onDuplicate(set.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Clone</span>
              </button>
              <a
                href={`/api/sets/${set.id}/export?format=csv`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] no-underline px-3 py-2 text-xs font-semibold apple-press"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </a>
              <a
                href={`/api/sets/${set.id}/export?format=tsv`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] no-underline px-3 py-2 text-xs font-semibold apple-press"
              >
                <Download className="w-3.5 h-3.5" />
                <span>TSV</span>
              </a>
              <a
                href={`/api/sets/${set.id}/export?format=json`}
                download={`${set.shareSlug || set.id}.json`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] no-underline px-3 py-2 text-xs font-semibold apple-press"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </a>
            </>
          )}
          <button
            onClick={handleCopyShare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{copiedShare ? 'Link Copied!' : 'Share'}</span>
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Title & Summary */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 shadow-[var(--shadow-card)] space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {set.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-muted)]"
                >
                  #{t}
                </span>
              ))}
              <span className="text-xs text-[var(--ink-muted)] font-mono-num">
                {set.termLang} → {set.defLang}
              </span>
            </div>
            <h1 className="font-editorial text-3xl md:text-4xl text-[var(--ink)]">{set.title}</h1>
            {set.description && <p className="text-sm text-[var(--ink-muted)] max-w-2xl">{set.description}</p>}
          </div>

          <div className="flex items-center gap-3 shrink-0 text-center">
            <div className="rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border)] px-4 py-2.5">
              <div className="font-mono-num text-xl font-bold text-[var(--ink)]">{cards.length}</div>
              <div className="text-[11px] text-[var(--ink-muted)]">Terms</div>
            </div>
            <div className="rounded-2xl bg-[var(--sage-soft)] border border-[var(--sage)]/20 px-4 py-2.5">
              <div className="font-mono-num text-xl font-bold text-[var(--sage)]">{masteredCount}</div>
              <div className="text-[11px] text-[var(--sage)]">Mastered</div>
            </div>
          </div>
        </div>

        {/* Starred-only toggle + Study Mode Launcher */}
        <div className="space-y-3 pt-3 border-t border-[var(--border)] no-print">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Choose Study Mode
            </span>
            {starredCount > 0 && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={starredOnlyStudy}
                  onChange={(e) => setStarredOnlyStudy(e.target.checked)}
                  className="accent-[var(--amber)] w-4 h-4"
                />
                <Star className="w-3.5 h-3.5 text-[var(--amber)] fill-[var(--amber)]" />
                <span>Study {starredCount} starred only</span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
            {modeCards.map((m) => (
              <button
                key={m.mode}
                disabled={m.disabled || cards.length === 0}
                onClick={() => onLaunchMode(set.id, m.mode, starredOnlyStudy, !canManage ? set : undefined)}
                className="group rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface)] hover:border-[var(--accent)] disabled:opacity-40 disabled:pointer-events-none p-3.5 text-left apple-card apple-press cursor-pointer flex flex-col gap-2"
              >
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${m.accent}`}>
                  {m.icon}
                </div>
                <div>
                  <div className="font-semibold text-sm text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                    {m.label}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">{m.desc}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Diagram Preview & Leaderboards if present */}
      {(hasDiagram || leaderboard.matchTop.length > 0 || leaderboard.blastTop.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 no-print">
          {hasDiagram && (
            <div className="lg:col-span-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-sm text-[var(--ink)]">Interactive Diagram</h2>
                <button
                  onClick={() => onLaunchMode(set.id, 'diagram', false, !canManage ? set : undefined)}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer apple-press"
                >
                  Open Diagram Quiz →
                </button>
              </div>
              <div className="relative rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--surface-elevated)]">
                <img src={set.diagramImage} alt={set.title} className="w-full h-auto block" />
                {pinnedCards.map((c, idx) => (
                  <div
                    key={c.id}
                    title={`#${idx + 1} ${c.term}: ${c.definition}`}
                    style={{ left: `${c.diagram_x}%`, top: `${c.diagram_y}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[var(--accent)] text-white text-[11px] font-mono-num font-bold flex items-center justify-center shadow-md ring-2 ring-white"
                  >
                    {idx + 1}
                  </div>
                ))}
              </div>
            </div>
          )}

          {(leaderboard.matchTop.length > 0 || leaderboard.blastTop.length > 0) && (
            <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] space-y-4">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[var(--amber)]" />
                <h2 className="font-semibold text-sm text-[var(--ink)]">Personal Records</h2>
              </div>

              {leaderboard.matchTop.length > 0 && (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold mb-1.5">
                    Fastest Match
                  </div>
                  <div className="space-y-1">
                    {leaderboard.matchTop.map((row, idx) => (
                      <div key={idx} className="flex justify-between text-xs py-1">
                        <span className="text-[var(--ink)]">
                          #{idx + 1} {row.display_name}
                        </span>
                        <span className="font-mono-num font-semibold text-[var(--sage)]">
                          {(row.duration_ms / 1000).toFixed(2)}s
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {leaderboard.blastTop.length > 0 && (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold mb-1.5">
                    Blast High Scores
                  </div>
                  <div className="space-y-1">
                    {leaderboard.blastTop.map((row, idx) => (
                      <div key={idx} className="flex justify-between text-xs py-1">
                        <span className="text-[var(--ink)]">
                          #{idx + 1} {row.display_name}
                        </span>
                        <span className="font-mono-num font-semibold text-[var(--accent)]">{row.score} pts</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Terms List */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${cards.length})`],
                ['starred', `Starred (${starredCount})`],
                ['learning', `Learning (${cards.length - masteredCount})`],
                ['mastered', `Mastered (${masteredCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilterTab(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer transition-all apple-press ${
                  filterTab === key
                    ? 'bg-[var(--ink)] text-[var(--bg)] shadow-xs'
                    : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search terms..."
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 py-1.5 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            {canManage && (masteredCount > 0 || learningCount > 0) && (
              <button
                onClick={handleResetProgress}
                title="Reset mastery progress for this set"
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs text-[var(--ink-muted)] cursor-pointer apple-press"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Progress</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredCards.map((card, idx) => (
            <div
              key={card.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 md:p-5 shadow-[var(--shadow-card)] grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
            >
              <div className="md:col-span-4 flex items-start justify-between gap-2 md:border-r md:border-[var(--border)] md:pr-4">
                <div className="space-y-1.5 min-w-0">
                  <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">#{idx + 1}</span>
                  <div className="text-base font-semibold text-[var(--ink)] break-words">
                    <RichText text={card.term} />
                  </div>
                  {card.term_image && (
                    <img
                      src={card.term_image}
                      alt=""
                      className="mt-2 max-h-24 rounded-lg border border-[var(--border)] object-contain"
                    />
                  )}
                </div>
                <button
                  onClick={() =>
                    card.term_audio ? playAudioUrl(card.term_audio) : speakText(card.term, set.termLang, ttsRate)
                  }
                  className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-muted)] cursor-pointer no-print shrink-0 apple-press"
                  title="Listen"
                  aria-label="Listen to term"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>

              <div className="md:col-span-6 space-y-1.5">
                <div className="text-sm text-[var(--ink)] leading-relaxed break-words">
                  <RichText text={card.definition} />
                </div>
                {card.hint && (
                  <div className="text-xs text-[var(--ink-muted)] italic">Hint: {card.hint}</div>
                )}
                {card.def_image && (
                  <img
                    src={card.def_image}
                    alt=""
                    className="mt-2 max-h-24 rounded-lg border border-[var(--border)] object-contain"
                  />
                )}
              </div>

              <div className="md:col-span-2 flex items-center justify-end gap-2 no-print">
                {(card.box || 0) === 3 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sage-soft)] text-[var(--sage)] px-2.5 py-1 text-[11px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    Mastered
                  </span>
                ) : (card.box || 0) > 0 ? (
                  <span className="rounded-full bg-[var(--amber-soft)] text-[var(--amber)] px-2.5 py-1 text-[11px] font-semibold">
                    Learning
                  </span>
                ) : null}

                {canManage && (
                  <button
                    onClick={() => void handleStar(card)}
                    title={card.starred ? 'Unstar' : 'Star for focused study'}
                    aria-label={card.starred ? 'Unstar card' : 'Star card'}
                    className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
                  >
                    <Star
                      className={`w-4 h-4 transition-colors ${
                        card.starred ? 'text-[var(--amber)] fill-[var(--amber)]' : 'text-[var(--ink-muted)]'
                      }`}
                    />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Quick-Add Card */}
        {canManage && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickTerm.trim() || !quickDef.trim()) return;
              setAddingQuick(true);
              try {
                await api.quickAddCard(set.id, {
                  term: quickTerm.trim(),
                  definition: quickDef.trim(),
                  hint: quickHint.trim(),
                });
                setQuickTerm('');
                setQuickDef('');
                setQuickHint('');
                onNotify?.('Card added to set', 'success');
                await load();
              } catch (err) {
                onNotify?.(err instanceof Error ? err.message : 'Failed to add card', 'error');
              } finally {
                setAddingQuick(false);
              }
            }}
            className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-4 md:p-5 space-y-3 no-print"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Quick-Add Card to This Set
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={quickTerm}
                onChange={(e) => setQuickTerm(e.target.value)}
                placeholder="New term..."
                className="md:col-span-4 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <input
                type="text"
                value={quickDef}
                onChange={(e) => setQuickDef(e.target.value)}
                placeholder="Definition..."
                className="md:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <input
                type="text"
                value={quickHint}
                onChange={(e) => setQuickHint(e.target.value)}
                placeholder="Hint (optional)"
                className="md:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={addingQuick || !quickTerm.trim() || !quickDef.trim()}
                className="md:col-span-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
