import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Heart, Pause, Play, RotateCcw, Zap } from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { playCorrectSound, playWrongSound } from '../../utils/sounds';
import { clearStudyState, hydrateCardsByIds, loadStudyState, saveStudyState, shuffleArray } from '../../utils/studyProgress';

interface Props {
  set: StudySet;
  cards: Card[];
  onExit: () => void;
  onProgressUpdated: () => void;
}

interface FloatingOption {
  id: string;
  text: string;
  isAnswer: boolean;
}

export function BlastMode({ set, cards, onExit, onProgressUpdated }: Props) {
  const storageKey = `blast:${set.id}`;
  const saved = useMemo(
    () =>
      loadStudyState<{
        roundCardIds: string[];
        idx: number;
        lives: number;
        score: number;
        streak: number;
      }>(storageKey),
    [storageKey]
  );

  const [roundCards, setRoundCards] = useState<Card[]>(
    () => hydrateCardsByIds(saved?.roundCardIds, cards) || shuffleArray(cards)
  );
  const [idx, setIdx] = useState(() => {
    const r = hydrateCardsByIds(saved?.roundCardIds, cards) || cards;
    return saved && saved.idx >= 0 && saved.idx < r.length ? saved.idx : 0;
  });
  const [lives, setLives] = useState(() => (saved && saved.lives > 0 ? saved.lives : 3));
  const [score, setScore] = useState(() => saved?.score ?? 0);
  const [streak, setStreak] = useState(() => saved?.streak ?? 0);
  const [timeLeft, setTimeLeft] = useState(100);
  const [paused, setPaused] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [options, setOptions] = useState<FloatingOption[]>([]);
  const [flash, setFlash] = useState<'hit' | 'miss' | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const timeoutHandledRef = useRef(false);

  useEffect(() => {
    if (gameOver || roundCards.length === 0) return;
    saveStudyState(storageKey, {
      roundCardIds: roundCards.map((c) => c.id),
      idx,
      lives,
      score,
      streak,
    });
  }, [storageKey, roundCards, idx, lives, score, streak, gameOver]);

  const current = roundCards[idx];

  const buildOptions = useCallback(
    (card: Card) => {
      const seen = new Set<string>([card.term]);
      const distractors: FloatingOption[] = [];
      for (const c of shuffleArray(cards)) {
        if (c.id === card.id) continue;
        if (!seen.has(c.term)) {
          seen.add(c.term);
          distractors.push({ id: c.id, text: c.term, isAnswer: false });
          if (distractors.length >= 3) break;
        }
      }
      setOptions(shuffleArray([{ id: card.id, text: card.term, isAnswer: true }, ...distractors]));
    },
    [cards]
  );

  useEffect(() => {
    if (!current || gameOver) return;
    buildOptions(current);
    setTimeLeft(100);
    timeoutHandledRef.current = false;
  }, [idx, gameOver, current, buildOptions]);

  const finishGame = useCallback(
    (finalScore: number) => {
      clearStudyState(storageKey);
      setGameOver(true);
      void api
        .recordSession({
          setId: set.id,
          mode: 'blast',
          score: finalScore,
          total: roundCards.length,
          durationMs: Date.now() - startedAt,
        })
        .catch(() => {});
      onProgressUpdated();
    },
    [onProgressUpdated, roundCards.length, set.id, startedAt, storageKey]
  );

  const handleMiss = useCallback(() => {
    playWrongSound();
    setFlash('miss');
    setTimeout(() => setFlash(null), 300);
    setStreak(0);
    const nextLives = lives - 1;
    setLives(nextLives);
    if (nextLives <= 0) {
      finishGame(score);
      return;
    }
    if (idx + 1 >= roundCards.length) {
      setRoundCards(shuffleArray(cards));
      setIdx(0);
    } else {
      setIdx((i) => i + 1);
    }
  }, [cards, finishGame, idx, lives, roundCards.length, score]);

  const handlePick = useCallback(
    (opt: FloatingOption) => {
      if (gameOver || paused) return;
      if (opt.isAnswer) {
        playCorrectSound();
        const nextStreak = streak + 1;
        const mult = nextStreak >= 6 ? 3 : nextStreak >= 3 ? 2 : 1;
        const pts = 100 * mult + Math.round(timeLeft);
        setScore((s) => s + pts);
        setStreak(nextStreak);
        setFlash('hit');
        setTimeout(() => setFlash(null), 250);

        if (idx + 1 >= roundCards.length) {
          setRoundCards(shuffleArray(cards));
          setIdx(0);
        } else {
          setIdx((i) => i + 1);
        }
      } else {
        handleMiss();
      }
    },
    [cards, gameOver, handleMiss, idx, paused, roundCards.length, streak, timeLeft]
  );

  // Pure countdown ticker (never calls side effects inside setState updater)
  useEffect(() => {
    if (gameOver || paused || !current) return;
    const t = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1.5));
    }, 120);
    return () => clearInterval(t);
  }, [gameOver, paused, current]);

  useEffect(() => {
    if (gameOver || paused || !current || timeLeft > 0 || timeoutHandledRef.current) return;
    timeoutHandledRef.current = true;
    handleMiss();
  }, [timeLeft, gameOver, paused, current, handleMiss]);

  const keyPickRef = useRef<(opt: FloatingOption) => void>(() => {});
  keyPickRef.current = handlePick;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (gameOver || paused) return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        const opt = optionsRef.current[Number(e.key) - 1];
        if (opt) keyPickRef.current(opt);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameOver, paused]);

  function restart() {
    clearStudyState(storageKey);
    setRoundCards(shuffleArray(cards));
    setIdx(0);
    setLives(3);
    setScore(0);
    setStreak(0);
    setTimeLeft(100);
    setPaused(false);
    setGameOver(false);
    setStartedAt(Date.now());
  }

  if (cards.length < 2) {
    return (
      <div className="max-w-lg mx-auto py-14 text-center space-y-4">
        <p className="text-sm text-[var(--ink-muted)]">Blast mode needs at least 2 cards in the deck.</p>
        <button
          onClick={onExit}
          className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
        >
          Back to Set
        </button>
      </div>
    );
  }

  const mult = streak >= 6 ? 3 : streak >= 3 ? 2 : 1;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Blast</span>
        </button>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                className={`w-4 h-4 transition-all ${
                  i < lives ? 'text-[var(--accent)] fill-[var(--accent)] scale-100' : 'text-[var(--border-strong)] scale-90'
                }`}
              />
            ))}
          </div>
          <div className="rounded-xl bg-[var(--surface)] border border-[var(--border)] px-3 py-1 font-mono-num text-sm font-bold shadow-xs">
            {score} pts {mult > 1 && <span className="text-[var(--amber)] ml-1">×{mult}</span>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            onClick={restart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restart
          </button>
        </div>
      </div>

      {gameOver ? (
        <div className="max-w-md mx-auto py-10 animate-apple-view">
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-float)] text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Zap className="w-7 h-7" />
            </div>
            <h2 className="font-editorial text-4xl text-[var(--ink)]">{score} Points</h2>
            <p className="text-sm text-[var(--ink-muted)]">High-speed recall complete! Your score has been saved.</p>
            <div className="flex justify-center gap-3">
              <button
                onClick={restart}
                className="rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
              >
                Play Again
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
      ) : (
        <div className="space-y-4">
          {/* Prompt Target */}
          <div
            className={`rounded-3xl border p-6 text-center transition-colors shadow-[var(--shadow-card)] ${
              flash === 'hit'
                ? 'border-[var(--sage)] bg-[var(--sage-soft)]'
                : flash === 'miss'
                ? 'border-[var(--danger)] bg-[var(--danger-soft)] animate-apple-shake'
                : 'border-[var(--border)] bg-[var(--surface)]'
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold mb-1.5">
              Blast the matching term
            </div>
            <div className="text-lg md:text-xl font-semibold text-[var(--ink)]">
              <RichText text={current?.definition || ''} />
            </div>
            <div className="mt-4 h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-100 ease-linear"
                style={{ width: `${timeLeft}%` }}
              />
            </div>
          </div>

          {/* Arena */}
          <div className="relative rounded-3xl border border-[var(--border)] bg-[var(--surface-elevated)] p-6">
            {paused ? (
              <div className="h-[260px] flex flex-col items-center justify-center gap-3">
                <p className="font-editorial text-3xl text-[var(--ink)]">Game Paused</p>
                <button
                  onClick={() => setPaused(false)}
                  className="rounded-xl bg-[var(--accent)] text-white px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
                >
                  Resume Blast
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-h-[260px] items-stretch">
                {options.map((opt, oi) => (
                  <button
                    key={opt.id}
                    onClick={() => handlePick(opt)}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] shadow-[var(--shadow-card)] apple-card apple-press p-5 text-left flex items-center gap-3.5 cursor-pointer"
                  >
                    <span className="font-mono-num text-xs font-bold rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] px-2.5 py-1 shrink-0">
                      {oi + 1}
                    </span>
                    <span className="text-sm md:text-base font-semibold text-[var(--ink)] break-words">
                      <RichText text={opt.text} />
                    </span>
                  </button>
                ))}
              </div>
            )}
            <p className="mt-3 text-center text-[11px] text-[var(--ink-muted)]">
              Tip: Press <kbd className="rounded bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 font-mono-num">1</kbd>–<kbd className="rounded bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 font-mono-num">4</kbd> on your keyboard to blast faster.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
