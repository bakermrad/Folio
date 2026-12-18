import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Flame,
  Layers,
  Plus,
  Sparkles,
  Target,
  Clock,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import type { Card, DashboardData, StudySet, StudyMode } from '../types';
import { RichText } from '../utils/renderRichText';

interface Props {
  data: DashboardData | null;
  sets: StudySet[];
  onOpenSet: (setId: string) => void;
  onLaunchMode: (setId: string, mode: StudyMode) => void;
  onStartDueReview: () => void;
  onDrillWeakCards: (cards: Card[]) => void;
  onCreateSet: () => void;
  onOpenSmartNotes: () => void;
}

export function DashboardView({
  data,
  sets,
  onOpenSet,
  onLaunchMode,
  onStartDueReview,
  onDrillWeakCards,
  onCreateSet,
  onOpenSmartNotes,
}: Props) {
  const todayStudied = data?.todayStudied ?? 0;
  const dailyGoal = data?.dailyGoal ?? 20;
  const goalPct = Math.min(100, Math.round((todayStudied / Math.max(1, dailyGoal)) * 100));

  // Build 70-day grid (10 weeks x 7 days)
  const activityMap = new Map((data?.heatmap || []).map((h) => [h.day, h.count]));
  const days: { day: string; count: number }[] = [];
  for (let i = 69; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({ day: key, count: activityMap.get(key) || 0 });
  }

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 shadow-[var(--shadow-card)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-medium text-[var(--ink-muted)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Self-Hosted Studio · Unlimited Study Modes</span>
            </div>
            <h1 className="font-editorial text-4xl md:text-5xl tracking-tight text-[var(--ink)]">
              Your quiet desk for deep recall.
            </h1>
            <p className="text-sm md:text-base text-[var(--ink-muted)] leading-relaxed">
              Master anything with adaptive spaced repetition, timed matching, custom practice exams, interactive
              diagrams, and offline-ready smart notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(data?.dueCount ?? 0) > 0 && (
              <button
                onClick={onStartDueReview}
                className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-5 py-3 text-sm font-semibold shadow-sm cursor-pointer apple-press"
              >
                <Brain className="w-4 h-4" />
                <span>Review {data?.dueCount} Due Cards</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onCreateSet}
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] px-4 py-3 text-sm font-semibold cursor-pointer apple-press"
            >
              <Plus className="w-4 h-4 text-[var(--accent)]" />
              <span>New Study Set</span>
            </button>
            <button
              onClick={onOpenSmartNotes}
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] text-[var(--ink)] px-4 py-3 text-sm font-semibold cursor-pointer apple-press"
            >
              <Sparkles className="w-4 h-4 text-[var(--amber)]" />
              <span>Paste Smart Notes</span>
            </button>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)] uppercase tracking-wider">
            <span>Study Streak</span>
            <Flame className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold">{data?.streak ?? 0}</span>
            <span className="text-sm text-[var(--ink-muted)]">days</span>
          </div>
          <p className="mt-1.5 text-xs text-[var(--ink-muted)]">Consistent daily recall builds long-term memory.</p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)] uppercase tracking-wider">
            <span>Daily Goal</span>
            <Target className="w-4 h-4 text-[var(--sage)]" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <div>
              <span className="font-mono-num text-3xl font-bold">{todayStudied}</span>
              <span className="text-sm text-[var(--ink-muted)] font-mono-num"> / {dailyGoal}</span>
            </div>
            <span className="text-xs font-semibold text-[var(--sage)] font-mono-num">{goalPct}%</span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--sage)] transition-all duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)] uppercase tracking-wider">
            <span>Cards Mastered</span>
            <CheckCircle2 className="w-4 h-4 text-[var(--sage)]" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold">{data?.masteredCount ?? 0}</span>
            <span className="text-sm text-[var(--ink-muted)] font-mono-num">/ {data?.totalCards ?? 0}</span>
          </div>
          <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
            {data?.familiarCount ?? 0} cards currently in active learning.
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)] uppercase tracking-wider">
            <span>Library Size</span>
            <Layers className="w-4 h-4 text-[var(--amber)]" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono-num text-3xl font-bold">{data?.totalSets ?? sets.length}</span>
            <span className="text-sm text-[var(--ink-muted)]">study sets</span>
          </div>
          <p className="mt-1.5 text-xs text-[var(--ink-muted)]">Unlimited decks, folders &amp; media uploads.</p>
        </div>
      </section>

      {/* Main Grid: Jump Back In + Heatmap/Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Sets */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-2xl text-[var(--ink)]">Jump Back In</h2>
            <span className="text-xs text-[var(--ink-muted)]">{sets.length} sets available</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sets.slice(0, 4).map((set) => {
              const total = set.cardCount || 0;
              const mastered = set.masteredCount || 0;
              const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;
              return (
                <div
                  key={set.id}
                  className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card hover:border-[var(--accent)]/45 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                      <span className="font-mono-num">{total} cards</span>
                      {set.diagramImage && (
                        <span className="rounded-md bg-[var(--amber-soft)] text-[var(--amber)] px-2 py-0.5 font-medium">
                          Diagram
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => onOpenSet(set.id)}
                      className="mt-2 text-left block w-full cursor-pointer"
                    >
                      <h3 className="font-semibold text-base text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors line-clamp-2 leading-snug">
                        {set.title}
                      </h3>
                      <p className="mt-1 text-xs text-[var(--ink-muted)] line-clamp-2">{set.description || 'No description'}</p>
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-[var(--ink-muted)] mb-1">
                        <span>Mastery</span>
                        <span className="font-mono-num">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--sage)] transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        disabled={total === 0}
                        onClick={() => onLaunchMode(set.id, 'flashcards')}
                        className="flex-1 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-40 text-[var(--ink)] text-xs font-semibold py-2 cursor-pointer apple-press"
                      >
                        Flashcards
                      </button>
                      <button
                        disabled={total === 0}
                        onClick={() => onLaunchMode(set.id, 'learn')}
                        className="flex-1 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--sage)] hover:text-white disabled:opacity-40 text-[var(--ink)] text-xs font-semibold py-2 cursor-pointer apple-press"
                      >
                        Learn
                      </button>
                      <button
                        onClick={() => onOpenSet(set.id)}
                        className="rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] px-2.5 py-2 text-xs font-medium text-[var(--ink-muted)] cursor-pointer apple-press"
                        title="Open set"
                        aria-label={`Open ${set.title}`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Heatmap + Recent Activity */}
        <div className="space-y-4">
          <h2 className="font-editorial text-2xl text-[var(--ink)]">70-Day Cadence</h2>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] space-y-5">
            <div>
              <div className="grid grid-cols-10 gap-1.5">
                {days.map((d) => {
                  const bg =
                    d.count === 0
                      ? 'bg-[var(--surface-muted)]'
                      : d.count < 5
                      ? 'bg-[var(--sage)]/35'
                      : d.count < 15
                      ? 'bg-[var(--sage)]/70'
                      : 'bg-[var(--sage)]';
                  return (
                    <div
                      key={d.day}
                      title={`${d.day}: ${d.count} study actions`}
                      className={`aspect-square rounded-[5px] ${bg} transition-transform duration-150 hover:scale-110`}
                    />
                  );
                })}
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span>10 weeks ago</span>
                <span className="inline-flex items-center gap-1">
                  <span>Less</span>
                  <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--surface-muted)]" />
                  <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--sage)]/35" />
                  <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--sage)]/70" />
                  <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--sage)]" />
                  <span>More</span>
                </span>
                <span>Today</span>
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)] uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                <span>Recent Sessions</span>
              </div>
              {(data?.recentSessions || []).length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">Complete a study mode to log your first session.</p>
              ) : (
                <div className="space-y-1.5">
                  {(data?.recentSessions || []).slice(0, 4).map((s) => (
                    <button
                      key={s.id}
                      onClick={() => onOpenSet(s.set_id)}
                      className="w-full flex items-center justify-between text-xs rounded-xl p-2 hover:bg-[var(--surface-muted)] cursor-pointer transition-colors text-left apple-press"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-medium text-[var(--ink)] truncate">{s.set_title}</p>
                        <p className="text-[11px] text-[var(--ink-muted)] capitalize">{s.mode}</p>
                      </div>
                      <div className="text-right shrink-0 font-mono-num">
                        {s.mode === 'match' ? (
                          <span className="text-[var(--sage)] font-semibold">{(s.duration_ms / 1000).toFixed(1)}s</span>
                        ) : (
                          <span className="text-[var(--ink)] font-semibold">
                            {s.score}/{s.total}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Needs Attention (Weakest Cards) */}
      {(data?.weakCards || []).length > 0 && (
        <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[var(--amber-soft)] text-[var(--amber)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-editorial text-2xl text-[var(--ink)]">Needs Attention</h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Terms you missed most recently — drill them directly to lock them into memory.
                </p>
              </div>
            </div>
            <button
              onClick={() => onDrillWeakCards(data!.weakCards!)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--amber)] hover:brightness-95 text-white px-4 py-2 text-xs font-semibold cursor-pointer apple-press"
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Drill {data!.weakCards!.length} Hardest Terms</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data!.weakCards!.slice(0, 6).map((card) => (
              <button
                key={card.id}
                onClick={() => card.set_id && onOpenSet(card.set_id)}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:border-[var(--accent)] p-3.5 text-left transition-all cursor-pointer space-y-1 apple-press"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[var(--ink-muted)] truncate">{card.set_title}</span>
                  <span className="rounded-md bg-[var(--danger-soft)] text-[var(--danger)] px-1.5 py-0.5 font-mono-num font-semibold shrink-0">
                    {card.wrong_count} missed
                  </span>
                </div>
                <div className="text-sm font-semibold text-[var(--ink)] truncate">
                  <RichText text={card.term} />
                </div>
                <div className="text-xs text-[var(--ink-muted)] line-clamp-1">
                  <RichText text={card.definition} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
