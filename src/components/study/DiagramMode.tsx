import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, MapPin, RotateCcw, XCircle } from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { playCompleteSound, playCorrectSound, playWrongSound } from '../../utils/sounds';
import { clearStudyState, hydrateCardsByIds, loadStudyState, saveStudyState, shuffleArray } from '../../utils/studyProgress';

interface Props {
  set: StudySet;
  cards: Card[];
  onExit: () => void;
  onProgressUpdated: () => void;
}

export function DiagramMode({ set, cards, onExit, onProgressUpdated }: Props) {
  const pinnedCards = useMemo(
    () => cards.filter((c) => c.diagram_x != null && c.diagram_y != null),
    [cards]
  );

  const storageKey = `diagram:${set.id}`;
  const saved = useMemo(
    () => loadStudyState<{ queueIds: string[]; score: number; attempts: number }>(storageKey),
    [storageKey]
  );

  const [queue, setQueue] = useState<Card[]>(
    () => hydrateCardsByIds(saved?.queueIds, pinnedCards) || shuffleArray(pinnedCards)
  );
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ correct: boolean; expectedId: string; pickedTerm?: string } | null>(null);
  const [score, setScore] = useState(() => saved?.score ?? 0);
  const [attempts, setAttempts] = useState(() => saved?.attempts ?? 0);
  const [startedAt, setStartedAt] = useState(() => Date.now());

  useEffect(() => {
    if (queue.length === 0) {
      clearStudyState(storageKey);
      return;
    }
    saveStudyState(storageKey, { queueIds: queue.map((c) => c.id), score, attempts });
  }, [storageKey, queue, score, attempts]);

  const current = queue[0];

  async function handlePinClick(card: Card) {
    if (!current || feedback) return;
    setSelectedPinId(card.id);
    const correct = card.id === current.id;
    if (correct) playCorrectSound();
    else playWrongSound();
    setFeedback({ correct, expectedId: current.id, pickedTerm: card.term });
    setAttempts((a) => a + 1);
    if (correct) setScore((s) => s + 1);
    await api.reviewCard(current.id, current.set_id || set.id, correct ? 3 : 0).catch(() => {});
  }

  const handleNext = useCallback(() => {
    if (!current || !feedback) return;
    const nextQueue = feedback.correct ? queue.slice(1) : [...queue.slice(1), current];
    setQueue(nextQueue);
    setSelectedPinId(null);
    setFeedback(null);
    if (nextQueue.length === 0) {
      playCompleteSound();
      void api
        .recordSession({
          setId: set.id,
          mode: 'diagram',
          score,
          total: Math.max(1, attempts),
          durationMs: Date.now() - startedAt,
        })
        .catch(() => {});
      onProgressUpdated();
    }
  }, [attempts, current, feedback, onProgressUpdated, queue, score, set.id, startedAt]);

  useEffect(() => {
    if (!feedback) return;
    function onKey(e: KeyboardEvent) {
      if (e.code === 'Enter') {
        e.preventDefault();
        handleNext();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, handleNext]);

  if (pinnedCards.length === 0 || !set.diagramImage) {
    return (
      <div className="max-w-lg mx-auto py-14 text-center space-y-4">
        <MapPin className="w-10 h-10 mx-auto text-[var(--ink-muted)]" />
        <h2 className="font-editorial text-3xl text-[var(--ink)]">No Diagram Pins Yet</h2>
        <p className="text-sm text-[var(--ink-muted)]">
          Open the Set Editor and click “Diagram” to upload an image and place pins.
        </p>
        <button
          onClick={onExit}
          className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
        >
          Back to Set
        </button>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="max-w-lg mx-auto py-12 animate-apple-view">
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-float)] text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--sage-soft)] text-[var(--sage)] flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="font-editorial text-4xl text-[var(--ink)]">Diagram Mastered!</h2>
          <p className="text-sm text-[var(--ink-muted)]">
            Accuracy: {score} / {attempts} pin selections ({Math.round((score / Math.max(1, attempts)) * 100)}%).
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => {
                clearStudyState(storageKey);
                setQueue(shuffleArray(pinnedCards));
                setScore(0);
                setAttempts(0);
                setStartedAt(Date.now());
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] px-4 py-2.5 text-sm font-semibold cursor-pointer apple-press"
            >
              <RotateCcw className="w-4 h-4" />
              Practice Again
            </button>
            <button
              onClick={onExit}
              className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Diagram</span>
        </button>
        <div className="font-mono-num text-xs text-[var(--ink-muted)]">
          Remaining: {queue.length} / {pinnedCards.length}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 relative rounded-3xl overflow-hidden border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
          <img src={set.diagramImage} alt={set.title} className="w-full h-auto block select-none" />
          {pinnedCards.map((c, idx) => {
            const isExpected = feedback?.expectedId === c.id;
            const isWrongPick = feedback && !feedback.correct && selectedPinId === c.id;
            let pinColor = 'bg-[var(--ink)] hover:bg-[var(--accent)] hover:scale-125';
            if (feedback) {
              if (isExpected) pinColor = 'bg-[var(--sage)] scale-125 ring-4 ring-[var(--sage)]/30';
              else if (isWrongPick) pinColor = 'bg-[var(--danger)] scale-110';
              else pinColor = 'bg-[var(--ink-muted)] opacity-50';
            }

            return (
              <button
                key={c.id}
                type="button"
                disabled={Boolean(feedback)}
                onClick={() => void handlePinClick(c)}
                style={{ left: `${c.diagram_x}%`, top: `${c.diagram_y}%` }}
                aria-label={`Diagram pin ${idx + 1}`}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-white text-xs font-mono-num font-bold flex items-center justify-center shadow-lg ring-2 ring-white transition-all cursor-pointer ${pinColor}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--ink-muted)]">
            Click the matching pin on the diagram
          </div>
          <div className="text-2xl font-editorial text-[var(--ink)]">
            <RichText text={current.term} />
          </div>
          <div className="text-sm text-[var(--ink-muted)] leading-relaxed">
            <RichText text={current.definition} />
          </div>
          {current.hint && (
            <div className="rounded-xl bg-[var(--amber-soft)] text-[var(--amber)] px-3 py-2 text-xs">
              Hint: {current.hint}
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-2xl p-4 space-y-3 animate-apple-view ${
                feedback.correct
                  ? 'bg-[var(--sage-soft)] text-[var(--sage)]'
                  : 'bg-[var(--danger-soft)] text-[var(--danger)]'
              }`}
            >
              <div className="flex items-start gap-2 text-sm font-semibold">
                {feedback.correct ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>
                  {feedback.correct
                    ? 'Pin identified!'
                    : `You clicked "${feedback.pickedTerm}". Look at the green pin for the correct spot.`}
                </span>
              </div>
              <button
                onClick={handleNext}
                className="w-full rounded-xl bg-[var(--ink)] text-[var(--bg)] py-2 text-xs font-semibold cursor-pointer apple-press"
              >
                Continue →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
