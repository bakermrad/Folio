import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Check,
  HelpCircle,
  RotateCcw,
  Shuffle,
  Star,
  Volume2,
  X,
  Play,
  Pause,
} from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { playAudioUrl, speakText } from '../../utils/tts';
import { playCompleteSound, playCorrectSound, playWrongSound } from '../../utils/sounds';
import {
  clearStudyState,
  hydrateCardsByIds,
  loadStudyState,
  previewNextInterval,
  saveStudyState,
  shuffleArray,
} from '../../utils/studyProgress';

interface Props {
  set: StudySet;
  cards: Card[];
  ttsRate: number;
  onExit: () => void;
  onProgressUpdated: () => void;
}

export function FlashcardsMode({ set, cards: initialCards, ttsRate, onExit, onProgressUpdated }: Props) {
  const storageKey = `flashcards:${set.id}`;
  const saved = useMemo(
    () =>
      loadStudyState<{
        deckIds: string[];
        index: number;
        flipped: boolean;
        frontWithDef: boolean;
        trackProgress: boolean;
        learningIds: string[];
        knownIds: string[];
      }>(storageKey),
    [storageKey]
  );

  const [deck, setDeck] = useState<Card[]>(() => hydrateCardsByIds(saved?.deckIds, initialCards) || initialCards);
  const [index, setIndex] = useState(() => {
    const d = hydrateCardsByIds(saved?.deckIds, initialCards) || initialCards;
    return saved && saved.index >= 0 && saved.index < d.length ? saved.index : 0;
  });
  const [flipped, setFlipped] = useState(() => Boolean(saved?.flipped));
  const [frontWithDef, setFrontWithDef] = useState(() => Boolean(saved?.frontWithDef));
  const [showHint, setShowHint] = useState(false);
  const [trackProgress, setTrackProgress] = useState(() => saved?.trackProgress ?? true);
  const [learningIds, setLearningIds] = useState<string[]>(() => saved?.learningIds || []);
  const [knownIds, setKnownIds] = useState<string[]>(() => saved?.knownIds || []);
  const [finished, setFinished] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const markingRef = useRef(false);

  useEffect(() => {
    if (finished || deck.length === 0) return;
    saveStudyState(storageKey, {
      deckIds: deck.map((c) => c.id),
      index,
      flipped,
      frontWithDef,
      trackProgress,
      learningIds,
      knownIds,
    });
  }, [storageKey, deck, index, flipped, frontWithDef, trackProgress, learningIds, knownIds, finished]);

  const current = deck[index];

  const speakCurrent = useCallback(
    (side: 'front' | 'back') => {
      if (!current) return;
      const showTerm = side === 'front' ? !frontWithDef : frontWithDef;
      if (showTerm) {
        if (current.term_audio) playAudioUrl(current.term_audio);
        else speakText(current.term, set.termLang, ttsRate);
      } else {
        if (current.def_audio) playAudioUrl(current.def_audio);
        else speakText(current.definition, set.defLang, ttsRate);
      }
    },
    [current, frontWithDef, set.defLang, set.termLang, ttsRate]
  );

  const advance = useCallback(
    (delta: number, overrideKnownCount?: number) => {
      setFlipped(false);
      setShowHint(false);
      if (index + delta >= deck.length) {
        setFinished(true);
        setAutoplay(false);
        clearStudyState(storageKey);
        playCompleteSound();
        const finalScore =
          overrideKnownCount !== undefined
            ? overrideKnownCount
            : trackProgress
            ? knownIds.length
            : deck.length;
        void api.recordSession({
          setId: set.id,
          mode: 'flashcards',
          score: finalScore,
          total: deck.length,
          durationMs: Date.now() - startedAt,
        });
        onProgressUpdated();
        return;
      }
      setIndex((i) => Math.max(0, Math.min(deck.length - 1, i + delta)));
    },
    [deck.length, index, knownIds.length, onProgressUpdated, set.id, startedAt, storageKey, trackProgress]
  );

  const markCard = useCallback(
    async (quality: 0 | 1 | 2 | 3) => {
      if (!current || markingRef.current) return;
      markingRef.current = true;
      try {
        const isKnow = quality >= 2;
        let nextKnownCount = knownIds.length;
        if (isKnow) {
          playCorrectSound();
          if (!knownIds.includes(current.id)) nextKnownCount += 1;
          setKnownIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]));
          setLearningIds((prev) => prev.filter((id) => id !== current.id));
        } else {
          playWrongSound();
          if (knownIds.includes(current.id)) nextKnownCount = Math.max(0, nextKnownCount - 1);
          setLearningIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]));
          setKnownIds((prev) => prev.filter((id) => id !== current.id));
        }
        const targetSetId = current.set_id || set.id;
        try {
          await api.reviewCard(current.id, targetSetId, quality);
        } catch {
          // Keep smooth progression even if offline/network hiccup
        }
        advance(1, nextKnownCount);
      } finally {
        markingRef.current = false;
      }
    },
    [advance, current, knownIds, set.id]
  );

  const toggleStar = useCallback(async () => {
    if (!current) return;
    const next = !current.starred;
    setDeck((prev) => prev.map((c) => (c.id === current.id ? { ...c, starred: next ? 1 : 0 } : c)));
    await api.toggleStar(current.id, current.set_id || set.id, next).catch(() => {});
  }, [current, set.id]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (finished) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        advance(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (index > 0) advance(-1);
      } else if (e.key === '1' && trackProgress) {
        void markCard(0);
      } else if (e.key === '2' && trackProgress) {
        void markCard(1);
      } else if (e.key === '3' && trackProgress) {
        void markCard(2);
      } else if (e.key === '4' && trackProgress) {
        void markCard(3);
      } else if (e.key.toLowerCase() === 's') {
        void toggleStar();
      } else if (e.key.toLowerCase() === 'h') {
        setShowHint((h) => !h);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, finished, index, markCard, toggleStar, trackProgress]);

  const currentId = current?.id;
  useEffect(() => {
    if (!autoSpeak || finished || !currentId) return;
    speakCurrent(flipped ? 'back' : 'front');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSpeak, index, flipped, finished, currentId]);

  useEffect(() => {
    if (!autoplay || finished) return;
    const timer = setInterval(() => {
      setFlipped((f) => {
        if (!f) return true;
        advance(1);
        return false;
      });
    }, 2600);
    return () => clearInterval(timer);
  }, [autoplay, finished, advance]);

  function shuffleDeck() {
    setDeck(shuffleArray(deck));
    setIndex(0);
    setFlipped(false);
    setFinished(false);
  }

  function restartWith(subset: Card[]) {
    clearStudyState(storageKey);
    setDeck(subset);
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
    setLearningIds([]);
    setKnownIds([]);
    setStartedAt(Date.now());
    setFinished(false);
  }

  const missedCards = useMemo(() => deck.filter((c) => learningIds.includes(c.id)), [deck, learningIds]);

  if (deck.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <p className="text-base text-[var(--ink-muted)]">No cards available in this selection.</p>
        <button
          onClick={onExit}
          className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
        >
          Back to Set
        </button>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="max-w-2xl mx-auto py-10 animate-apple-view">
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-float)] text-center space-y-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--sage-soft)] text-[var(--sage)] flex items-center justify-center">
            <Check className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="font-editorial text-4xl text-[var(--ink)]">Round Complete</h2>
            <p className="text-sm text-[var(--ink-muted)]">{set.title}</p>
          </div>

          {trackProgress && (
            <div className="grid grid-cols-2 gap-4 max-w-sm mx-auto">
              <div className="rounded-2xl bg-[var(--sage-soft)] p-4">
                <div className="font-mono-num text-3xl font-bold text-[var(--sage)]">{knownIds.length}</div>
                <div className="text-xs font-medium text-[var(--sage)]">Known</div>
              </div>
              <div className="rounded-2xl bg-[var(--amber-soft)] p-4">
                <div className="font-mono-num text-3xl font-bold text-[var(--amber)]">{learningIds.length}</div>
                <div className="text-xs font-medium text-[var(--amber)]">Still Learning</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {missedCards.length > 0 && (
              <button
                onClick={() => restartWith(missedCards)}
                className="rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-5 py-3 text-sm font-semibold cursor-pointer apple-press shadow-sm"
              >
                Study {missedCards.length} Missed Cards
              </button>
            )}
            <button
              onClick={() => restartWith(initialCards)}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-5 py-3 text-sm font-semibold cursor-pointer apple-press"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart Full Deck</span>
            </button>
            <button
              onClick={onExit}
              className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-3 text-sm font-semibold cursor-pointer apple-press"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  const frontText = frontWithDef ? current.definition : current.term;
  const backText = frontWithDef ? current.term : current.definition;
  const frontImage = frontWithDef ? current.def_image : current.term_image;
  const backImage = frontWithDef ? current.term_image : current.def_image;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Mode Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Flashcards</span>
        </button>

        <div className="flex items-center gap-2">
          {trackProgress && (learningIds.length > 0 || knownIds.length > 0) && (
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono-num">
              <span className="rounded-full bg-[var(--amber-soft)] text-[var(--amber)] px-2 py-0.5 font-semibold">
                {learningIds.length} learning
              </span>
              <span className="rounded-full bg-[var(--sage-soft)] text-[var(--sage)] px-2 py-0.5 font-semibold">
                {knownIds.length} known
              </span>
            </div>
          )}
          <div className="font-mono-num text-sm font-semibold text-[var(--ink)] px-2">
            {index + 1} / {deck.length}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setAutoSpeak((v) => !v)}
            title="Automatically speak card text"
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press ${
              autoSpeak
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Auto-Speak</span>
          </button>
          <button
            onClick={() => setTrackProgress((v) => !v)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press ${
              trackProgress
                ? 'border-[var(--sage)] bg-[var(--sage-soft)] text-[var(--sage)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]'
            }`}
          >
            Track: {trackProgress ? 'On' : 'Off'}
          </button>
          <button
            onClick={() => {
              setFrontWithDef((v) => !v);
              setFlipped(false);
            }}
            title="Swap front & back"
            aria-label="Swap front and back"
            className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
          <button
            onClick={shuffleDeck}
            title="Shuffle deck"
            aria-label="Shuffle deck"
            className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
          >
            <Shuffle className="w-4 h-4" />
          </button>
          <button
            onClick={() => setAutoplay((a) => !a)}
            title="Auto-play flashcards"
            aria-label={autoplay ? 'Pause autoplay' : 'Start autoplay'}
            className={`p-2 rounded-xl border cursor-pointer apple-press ${
              autoplay
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            {autoplay ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{ width: `${((index + 1) / deck.length) * 100}%` }}
        />
      </div>

      {/* 3D Index Card */}
      <div key={`${current.id}-${index}`} className="perspective-1200 h-[360px] md:h-[420px] animate-apple-card">
        <div
          onClick={() => setFlipped((f) => !f)}
          className={`flip-card-inner cursor-pointer ${flipped ? 'is-flipped' : ''}`}
        >
          {/* FRONT */}
          <div
            aria-hidden={flipped}
            className="flip-card-face flip-card-front rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-float)] p-6 md:p-10 flex flex-col justify-between overflow-hidden"
          >
            <div className="index-card-lines pointer-events-none absolute inset-0" />
            <div className="relative z-10 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-muted)]">
                {frontWithDef ? 'Definition' : 'Term'}
              </span>
              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                {current.hint && (
                  <button
                    onClick={() => setShowHint((h) => !h)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Hint</span>
                  </button>
                )}
                <button
                  onClick={() => speakCurrent('front')}
                  className="p-2 rounded-xl hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer apple-press"
                  title="Listen"
                  aria-label="Listen to front"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  onClick={toggleStar}
                  className="p-2 rounded-xl hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
                  title="Star (S)"
                  aria-label="Toggle star"
                >
                  <Star
                    className={`w-4 h-4 transition-colors ${
                      current.starred ? 'text-[var(--amber)] fill-[var(--amber)]' : 'text-[var(--ink-muted)]'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="relative z-10 my-auto text-center space-y-4 px-4">
              {frontImage && (
                <img
                  src={frontImage}
                  alt=""
                  className="mx-auto max-h-36 rounded-xl border border-[var(--border)] object-contain"
                />
              )}
              <div className="text-2xl md:text-4xl font-semibold text-[var(--ink)] leading-snug">
                <RichText text={frontText} />
              </div>
              {showHint && current.hint && (
                <div className="inline-block rounded-xl bg-[var(--amber-soft)] text-[var(--amber)] px-3.5 py-1.5 text-xs font-medium animate-apple-view">
                  Hint: {current.hint}
                </div>
              )}
            </div>

            <div className="relative z-10 text-center text-xs text-[var(--ink-muted)]">
              Click card or press <kbd className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono-num">Space</kbd> to flip
            </div>
          </div>

          {/* BACK */}
          <div
            aria-hidden={!flipped}
            className="flip-card-face flip-card-back rounded-3xl border border-[var(--accent)]/40 bg-[var(--surface)] shadow-[var(--shadow-float)] p-6 md:p-10 flex flex-col justify-between overflow-hidden"
          >
            <div className="relative z-10 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent)]">
                {frontWithDef ? 'Term' : 'Definition'}
              </span>
              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => speakCurrent('back')}
                  className="p-2 rounded-xl hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer apple-press"
                  aria-label="Listen to back"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  onClick={toggleStar}
                  className="p-2 rounded-xl hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
                  aria-label="Toggle star"
                >
                  <Star
                    className={`w-4 h-4 transition-colors ${
                      current.starred ? 'text-[var(--amber)] fill-[var(--amber)]' : 'text-[var(--ink-muted)]'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="relative z-10 my-auto text-center space-y-4 px-4 overflow-y-auto max-h-60">
              {backImage && (
                <img
                  src={backImage}
                  alt=""
                  className="mx-auto max-h-32 rounded-xl border border-[var(--border)] object-contain"
                />
              )}
              <div className="text-xl md:text-2xl text-[var(--ink)] leading-relaxed">
                <RichText text={backText} />
              </div>
            </div>

            <div className="relative z-10 text-center text-xs text-[var(--ink-muted)]">
              Press <kbd className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono-num">1</kbd>–<kbd className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono-num">4</kbd> to rate recall
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      {trackProgress ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            onClick={() => void markCard(0)}
            className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] hover:brightness-95 text-[var(--danger)] py-3 px-4 text-sm font-semibold cursor-pointer flex items-center justify-between gap-2 apple-press"
          >
            <span className="inline-flex items-center gap-1.5">
              <X className="w-4 h-4" />
              <span>Again</span>
            </span>
            <span className="text-[11px] font-mono-num opacity-80">{previewNextInterval(current, 0)} · 1</span>
          </button>
          <button
            onClick={() => void markCard(1)}
            className="rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] hover:brightness-95 text-[var(--amber)] py-3 px-4 text-sm font-semibold cursor-pointer flex items-center justify-between gap-2 apple-press"
          >
            <span>Hard</span>
            <span className="text-[11px] font-mono-num opacity-80">{previewNextInterval(current, 1)} · 2</span>
          </button>
          <button
            onClick={() => void markCard(2)}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] py-3 px-4 text-sm font-semibold cursor-pointer flex items-center justify-between gap-2 apple-press shadow-xs"
          >
            <span>Good</span>
            <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">{previewNextInterval(current, 2)} · 3</span>
          </button>
          <button
            onClick={() => void markCard(3)}
            className="rounded-2xl border border-[var(--sage)]/30 bg-[var(--sage-soft)] hover:brightness-95 text-[var(--sage)] py-3 px-4 text-sm font-semibold cursor-pointer flex items-center justify-between gap-2 apple-press"
          >
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              <span>Easy</span>
            </span>
            <span className="text-[11px] font-mono-num opacity-80">{previewNextInterval(current, 3)} · 4</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-4">
          <button
            disabled={index === 0}
            onClick={() => advance(-1)}
            className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] disabled:opacity-30 px-6 py-3 text-sm font-semibold cursor-pointer apple-press"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>
          <button
            onClick={() => advance(1)}
            className="inline-flex items-center gap-2 rounded-2xl bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--accent)] hover:text-white px-6 py-3 text-sm font-semibold cursor-pointer apple-press"
          >
            <span>{index === deck.length - 1 ? 'Finish' : 'Next'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
