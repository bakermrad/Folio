import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, RotateCcw, Volume2, XCircle } from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { speakText } from '../../utils/tts';
import { playCompleteSound, playCorrectSound, playWrongSound } from '../../utils/sounds';
import { clearStudyState, hydrateCardsByIds, loadStudyState, saveStudyState } from '../../utils/studyProgress';

interface Props {
  set: StudySet;
  cards: Card[];
  smartGrading: boolean;
  ttsRate: number;
  onExit: () => void;
  onProgressUpdated: () => void;
}

export function WriteMode({ set, cards, smartGrading, ttsRate, onExit, onProgressUpdated }: Props) {
  const storageKey = `write:${set.id}`;
  const saved = useMemo(
    () =>
      loadStudyState<{
        queueIds: string[];
        correctCount: number;
        dictationMode: boolean;
        input: string;
      }>(storageKey),
    [storageKey]
  );

  const [queue, setQueue] = useState<Card[]>(() => hydrateCardsByIds(saved?.queueIds, cards) || cards);
  const [dictationMode, setDictationMode] = useState(() => Boolean(saved?.dictationMode));
  const [input, setInput] = useState(() => saved?.input || '');
  const [feedback, setFeedback] = useState<{
    correct: boolean;
    typoForgiven?: boolean;
    semanticMatch?: boolean;
    expected: string;
  } | null>(null);
  const [correctCount, setCorrectCount] = useState(() => saved?.correctCount ?? 0);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (queue.length === 0) {
      clearStudyState(storageKey);
      return;
    }
    saveStudyState(storageKey, {
      queueIds: queue.map((c) => c.id),
      correctCount,
      dictationMode,
      input,
    });
  }, [storageKey, queue, correctCount, dictationMode, input]);

  const current = queue[0];

  useEffect(() => {
    if (dictationMode && current && !feedback) {
      speakText(current.term, set.termLang, ttsRate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictationMode, current?.id]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!current || feedback || !input.trim()) return;
    const res = await api.gradeAnswer(input, current.term, smartGrading);
    if (res.correct) playCorrectSound();
    else playWrongSound();
    setFeedback({
      correct: res.correct,
      typoForgiven: res.typoForgiven,
      semanticMatch: res.semanticMatch,
      expected: current.term,
    });
    await api.reviewCard(current.id, current.set_id || set.id, res.correct ? 2 : 0).catch(() => {});
  }

  const handleNext = useCallback(
    (overrideCorrect = false) => {
      if (!current || !feedback) return;
      const ok = overrideCorrect || feedback.correct;
      if (ok) {
        const nextCorrect = correctCount + 1;
        setCorrectCount(nextCorrect);
        if (overrideCorrect && !feedback.correct) {
          playCorrectSound();
          void api.reviewCard(current.id, current.set_id || set.id, 3).catch(() => {});
        }
        const nextQ = queue.slice(1);
        setQueue(nextQ);
        if (nextQ.length === 0) {
          playCompleteSound();
          void api
            .recordSession({
              setId: set.id,
              mode: 'write',
              score: nextCorrect,
              total: cards.length,
              durationMs: Date.now() - startedAt,
            })
            .catch(() => {});
          onProgressUpdated();
        }
      } else {
        setQueue((prev) => [...prev.slice(1), current]);
      }
      setInput('');
      setFeedback(null);
      setTimeout(() => inputRef.current?.focus(), 20);
    },
    [cards.length, correctCount, current, feedback, onProgressUpdated, queue, set.id, startedAt]
  );

  useEffect(() => {
    if (!feedback) return;
    function onKey(e: KeyboardEvent) {
      if (e.code === 'Enter') {
        e.preventDefault();
        handleNext(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, handleNext]);

  if (!current) {
    return (
      <div className="max-w-lg mx-auto py-12 animate-apple-view">
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-float)] text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--sage-soft)] text-[var(--sage)] flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="font-editorial text-4xl text-[var(--ink)]">All Terms Written!</h2>
          <p className="text-sm text-[var(--ink-muted)]">You mastered all {cards.length} terms in this set.</p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => {
                clearStudyState(storageKey);
                setQueue(cards);
                setCorrectCount(0);
                setStartedAt(Date.now());
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] px-4 py-2.5 text-sm font-semibold cursor-pointer apple-press"
            >
              <RotateCcw className="w-4 h-4" />
              Repeat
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

  const pct = cards.length > 0 ? Math.round(((cards.length - queue.length) / cards.length) * 100) : 0;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Write</span>
        </button>

        <span className="font-mono-num text-xs text-[var(--ink-muted)]">
          Remaining: {queue.length} / {cards.length}
        </span>

        <button
          onClick={() => setDictationMode((d) => !d)}
          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press ${
            dictationMode
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]'
          }`}
        >
          Audio Dictation: {dictationMode ? 'On' : 'Off'}
        </button>
      </div>

      <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--sage)] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div key={current.id} className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 shadow-[var(--shadow-float)] space-y-6 animate-apple-card">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            {dictationMode ? 'Listen and spell the term' : 'Type the term for this definition'}
          </span>
          <button
            type="button"
            onClick={() => speakText(dictationMode ? current.term : current.definition, dictationMode ? set.termLang : set.defLang, ttsRate)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--surface-muted)] hover:brightness-95 px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
          >
            <Volume2 className="w-4 h-4 text-[var(--accent)]" />
            <span>{dictationMode ? 'Replay Audio' : 'Speak'}</span>
          </button>
        </div>

        {!dictationMode && (
          <div className="text-xl font-medium text-[var(--ink)] leading-relaxed">
            <RichText text={current.definition} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            ref={inputRef}
            type="text"
            autoFocus
            disabled={Boolean(feedback)}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your answer..."
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3.5 text-base text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
          {!feedback && (
            <button
              type="submit"
              disabled={!input.trim()}
              className="rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
            >
              Check
            </button>
          )}
        </form>

        {feedback && (
          <div
            className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-apple-view ${
              feedback.correct
                ? 'bg-[var(--sage-soft)] text-[var(--sage)]'
                : 'bg-[var(--danger-soft)] text-[var(--danger)]'
            }`}
          >
            <div className="flex items-center gap-2 text-sm">
              {feedback.correct ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <XCircle className="w-5 h-5 shrink-0" />}
              <div>
                <div className="font-semibold">
                  {feedback.correct
                    ? feedback.semanticMatch
                      ? 'Correct (concept matched)'
                      : feedback.typoForgiven
                      ? 'Correct (typo forgiven)'
                      : 'Exact match!'
                    : 'Not quite'}
                </div>
                {(!feedback.correct || feedback.typoForgiven || feedback.semanticMatch) && (
                  <div className="text-[var(--ink)]">
                    {feedback.correct ? 'Full wording: ' : 'Answer: '}
                    <strong>
                      <RichText text={feedback.expected} />
                    </strong>
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!feedback.correct && (
                <button
                  type="button"
                  onClick={() => handleNext(true)}
                  className="rounded-xl border border-current/30 px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
                >
                  Override
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNext(false)}
                className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-4 py-1.5 text-xs font-semibold cursor-pointer apple-press"
              >
                Continue →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
