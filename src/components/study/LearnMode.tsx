import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, HelpCircle, RotateCcw, SlidersHorizontal, Sparkles, Volume2, XCircle } from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { speakText } from '../../utils/tts';
import { playCompleteSound, playCorrectSound, playWrongSound } from '../../utils/sounds';
import { clearStudyState, hydrateCardsByIds, loadStudyState, saveStudyState, shuffleArray } from '../../utils/studyProgress';
import { SegmentedControl } from '../ui';

interface Props {
  set: StudySet;
  cards: Card[];
  smartGrading: boolean;
  ttsRate: number;
  isDueQueue?: boolean;
  onExit: () => void;
  onProgressUpdated: () => void;
}

interface QuestionItem {
  card: Card;
  format: 'mcq' | 'written' | 'tf';
  promptSide: 'term' | 'definition';
  answerSide: 'term' | 'definition';
  options?: string[];
  tfCandidate?: string;
  tfIsTrue?: boolean;
}

type AnswerWithMode = 'term' | 'definition' | 'both';

export function LearnMode({
  set,
  cards: initialCards,
  smartGrading,
  ttsRate,
  isDueQueue = false,
  onExit,
  onProgressUpdated,
}: Props) {
  const storageKey = `learn:${isDueQueue ? 'due' : set.id}`;
  const saved = useMemo(() => {
    if (initialCards.length === 0) return null;
    return loadStudyState<{
      queueIds: string[];
      stageMap: Record<string, number>;
      totalAnswered: number;
      totalCorrect: number;
      turnIndex?: number;
      answerWith: AnswerWithMode;
      enableMcq: boolean;
      enableWritten: boolean;
      enableTf: boolean;
    }>(storageKey);
  }, [storageKey, initialCards.length]);

  const [answerWith, setAnswerWith] = useState<AnswerWithMode>(() => saved?.answerWith || 'term');
  const [turnIndex, setTurnIndex] = useState(() => saved?.turnIndex ?? 0);
  const [enableMcq, setEnableMcq] = useState(() => saved?.enableMcq ?? true);
  const [enableWritten, setEnableWritten] = useState(() => saved?.enableWritten ?? true);
  const [enableTf, setEnableTf] = useState(() => saved?.enableTf ?? true);
  const [showOptions, setShowOptions] = useState(false);

  // Adaptive mastery tracker within session (0 -> 1 -> 2 mastered)
  const [stageMap, setStageMap] = useState<Record<string, number>>(() => {
    if (saved?.stageMap) return saved.stageMap;
    const map: Record<string, number> = {};
    initialCards.forEach((c) => {
      map[c.id] = 0;
    });
    return map;
  });
  const [queue, setQueue] = useState<Card[]>(
    () => hydrateCardsByIds(saved?.queueIds, initialCards) || shuffleArray(initialCards)
  );
  const [typed, setTyped] = useState('');
  const [feedback, setFeedback] = useState<{
    correct: boolean;
    typoForgiven?: boolean;
    semanticMatch?: boolean;
    expected: string;
    userPicked: string;
    tfPicked?: boolean;
  } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [totalAnswered, setTotalAnswered] = useState(() => saved?.totalAnswered ?? 0);
  const [totalCorrect, setTotalCorrect] = useState(() => saved?.totalCorrect ?? 0);
  const [hydratedOnce, setHydratedOnce] = useState(() => initialCards.length > 0);
  const [completedSummary, setCompletedSummary] = useState<{ correct: number; total: number } | null>(null);
  const [poolCards, setPoolCards] = useState<Card[]>(initialCards);

  // Keep a stable reference to initial pool so live dueCards reloads don't scramble active session
  useEffect(() => {
    if (initialCards.length > 0 && poolCards.length === 0) {
      setPoolCards(initialCards);
    }
  }, [initialCards, poolCards.length]);

  // Re-hydrate once initialCards arrive asynchronously (e.g. Due Queue)
  useEffect(() => {
    if (hydratedOnce || initialCards.length === 0) return;
    setHydratedOnce(true);
    setPoolCards(initialCards);
    const lateSaved = loadStudyState<{
      queueIds: string[];
      stageMap: Record<string, number>;
      totalAnswered: number;
      totalCorrect: number;
      turnIndex?: number;
      answerWith: AnswerWithMode;
      enableMcq: boolean;
      enableWritten: boolean;
      enableTf: boolean;
    }>(storageKey);
    const restoredQ = hydrateCardsByIds(lateSaved?.queueIds, initialCards);
    if (lateSaved && restoredQ) {
      setQueue(restoredQ);
      setStageMap(lateSaved.stageMap || {});
      setTotalAnswered(lateSaved.totalAnswered || 0);
      setTotalCorrect(lateSaved.totalCorrect || 0);
      setTurnIndex(lateSaved.turnIndex ?? 0);
      setAnswerWith(lateSaved.answerWith || 'term');
      setEnableMcq(lateSaved.enableMcq ?? true);
      setEnableWritten(lateSaved.enableWritten ?? true);
      setEnableTf(lateSaved.enableTf ?? true);
    } else {
      const map: Record<string, number> = {};
      initialCards.forEach((c) => (map[c.id] = 0));
      setStageMap(map);
      setQueue(shuffleArray(initialCards));
    }
  }, [hydratedOnce, initialCards, storageKey]);

  const activePool = poolCards.length > 0 ? poolCards : initialCards;

  useEffect(() => {
    if (!hydratedOnce || activePool.length === 0 || queue.length === 0) return;
    saveStudyState(storageKey, {
      queueIds: queue.map((c) => c.id),
      stageMap,
      totalAnswered,
      totalCorrect,
      turnIndex,
      answerWith,
      enableMcq,
      enableWritten,
      enableTf,
    });
  }, [
    hydratedOnce,
    activePool.length,
    storageKey,
    queue,
    stageMap,
    totalAnswered,
    totalCorrect,
    turnIndex,
    answerWith,
    enableMcq,
    enableWritten,
    enableTf,
  ]);

  const currentCard = queue[0];
  const currentCardId = currentCard?.id;
  const currentStage = currentCardId ? stageMap[currentCardId] || 0 : 0;

  const question: QuestionItem | null = useMemo(() => {
    if (!currentCard) return null;
    const formats: Array<'mcq' | 'written' | 'tf'> = [];
    if (enableMcq && activePool.length >= 2) formats.push('mcq');
    if (enableTf && activePool.length >= 2) formats.push('tf');
    if (enableWritten) formats.push('written');
    if (formats.length === 0) formats.push('written');

    // Adaptive progression: stage 0 favors MCQ/TF, stage >= 1 favors Written
    let format: 'mcq' | 'written' | 'tf' = formats[0];
    if (currentStage >= 1 && formats.includes('written')) {
      format = 'written';
    } else if (formats.includes('mcq') && formats.includes('tf')) {
      format = Math.random() < 0.72 ? 'mcq' : 'tf';
    }

    const answerSide: 'term' | 'definition' =
      answerWith === 'both' ? (turnIndex % 2 === 0 ? 'term' : 'definition') : answerWith;
    const promptSide: 'term' | 'definition' = answerSide === 'term' ? 'definition' : 'term';
    const expected = answerSide === 'term' ? currentCard.term : currentCard.definition;

    if (format === 'mcq') {
      const seen = new Set<string>([expected]);
      const distractors: string[] = [];
      for (const c of shuffleArray(activePool)) {
        if (c.id === currentCard.id) continue;
        const val = answerSide === 'term' ? c.term : c.definition;
        if (!seen.has(val)) {
          seen.add(val);
          distractors.push(val);
          if (distractors.length >= 3) break;
        }
      }
      return {
        card: currentCard,
        format,
        promptSide,
        answerSide,
        options: shuffleArray([expected, ...distractors]),
      };
    }

    if (format === 'tf') {
      const isTrue = Math.random() < 0.5 || activePool.length < 2;
      const others = shuffleArray(activePool).filter((c) => {
        if (c.id === currentCard.id) return false;
        const val = answerSide === 'term' ? c.term : c.definition;
        return val !== expected;
      });
      const other = others[0];
      const candidate = isTrue || !other ? expected : answerSide === 'term' ? other.term : other.definition;
      return {
        card: currentCard,
        format,
        promptSide,
        answerSide,
        tfCandidate: candidate,
        tfIsTrue: candidate === expected,
      };
    }

    return { card: currentCard, format: 'written', promptSide, answerSide };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerWith, turnIndex, currentCardId, currentStage, enableMcq, enableTf, enableWritten, activePool.length]);

  const recordOutcome = useCallback(
    async (
      correct: boolean,
      expected: string,
      userPicked: string,
      typoForgiven = false,
      semanticMatch = false,
      tfPicked?: boolean
    ) => {
      if (!currentCard) return;
      if (correct) playCorrectSound();
      else playWrongSound();
      setFeedback({ correct, typoForgiven, semanticMatch, expected, userPicked, tfPicked });
      setTotalAnswered((n) => n + 1);
      if (correct) setTotalCorrect((n) => n + 1);

      await api.reviewCard(currentCard.id, currentCard.set_id || set.id, correct ? 2 : 0).catch(() => {});
    },
    [currentCard, set.id]
  );

  const handleMcqPick = useCallback(
    async (choice: string) => {
      if (feedback || !question) return;
      const expected = question.answerSide === 'term' ? question.card.term : question.card.definition;
      await recordOutcome(choice === expected, expected, choice);
    },
    [feedback, question, recordOutcome]
  );

  const handleTfPick = useCallback(
    async (choice: boolean) => {
      if (feedback || !question) return;
      const expected = question.answerSide === 'term' ? question.card.term : question.card.definition;
      await recordOutcome(choice === Boolean(question.tfIsTrue), expected, choice ? 'True' : 'False', false, false, choice);
    },
    [feedback, question, recordOutcome]
  );

  async function handleWrittenSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (feedback || !question || !typed.trim()) return;
    const expected = question.answerSide === 'term' ? question.card.term : question.card.definition;
    const graded = await api.gradeAnswer(typed, expected, smartGrading);
    await recordOutcome(graded.correct, expected, typed, graded.typoForgiven, graded.semanticMatch);
  }

  const canUseChoices = activePool.length >= 2 && (enableMcq || enableTf);
  const targetStage = enableWritten && canUseChoices ? 2 : 1;

  const advanceNext = useCallback(
    (overrideCorrect = false) => {
      if (!currentCard || !feedback) return;
      const wasCorrect = overrideCorrect || feedback.correct;
      const prevStage = stageMap[currentCard.id] || 0;
      const nextStage = wasCorrect ? prevStage + 1 : 0;

      setStageMap((prev) => ({ ...prev, [currentCard.id]: nextStage }));

      if (overrideCorrect && !feedback.correct) {
        playCorrectSound();
        setTotalCorrect((n) => n + 1);
        void api.reviewCard(currentCard.id, currentCard.set_id || set.id, 3).catch(() => {});
      }

      setQueue((prev) => {
        const rest = prev.slice(1);
        if (nextStage < targetStage) {
          const insertAt = Math.min(rest.length, wasCorrect ? 4 : 2);
          return [...rest.slice(0, insertAt), currentCard, ...rest.slice(insertAt)];
        }
        return rest;
      });

      setTurnIndex((t) => t + 1);
      setTyped('');
      setFeedback(null);
      setShowHint(false);
    },
    [currentCard, feedback, set.id, stageMap, targetStage]
  );

  useEffect(() => {
    if (queue.length === 0 && totalAnswered > 0 && !completedSummary) {
      setCompletedSummary({ correct: totalCorrect, total: totalAnswered });
      clearStudyState(storageKey);
      playCompleteSound();
      void api
        .recordSession({
          setId: set.id,
          mode: 'learn',
          score: totalCorrect,
          total: totalAnswered,
          durationMs: Date.now() - startedAt,
        })
        .catch(() => {});
      onProgressUpdated();
    }
  }, [queue.length, totalAnswered, totalCorrect, set.id, startedAt, onProgressUpdated, storageKey, completedSummary]);

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (!question) return;
    if (feedback) {
      if (e.code === 'Enter') {
        e.preventDefault();
        advanceNext(false);
      }
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (question.format === 'mcq' && question.options && ['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (question.options[idx]) void handleMcqPick(question.options[idx]);
    } else if (question.format === 'tf') {
      if (e.key === '1' || e.key.toLowerCase() === 't') void handleTfPick(true);
      else if (e.key === '2' || e.key.toLowerCase() === 'f') void handleTfPick(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const enabledTypesCount = (enableMcq ? 1 : 0) + (enableWritten ? 1 : 0) + (enableTf ? 1 : 0);

  const masteredInSession = Object.values(stageMap).filter((s) => s >= targetStage).length;
  const pct = activePool.length > 0 ? Math.round((masteredInSession / activePool.length) * 100) : 100;

  if ((activePool.length === 0 && !completedSummary) || queue.length === 0) {
    const finalStats = completedSummary || { correct: totalCorrect, total: totalAnswered };
    return (
      <div className="max-w-2xl mx-auto py-12 animate-apple-view">
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-float)] text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--sage-soft)] text-[var(--sage)] flex items-center justify-center">
            <Sparkles className="w-7 h-7" />
          </div>
          <h2 className="font-editorial text-4xl text-[var(--ink)]">
            {activePool.length === 0 && !completedSummary ? 'All Caught Up!' : 'Deck Mastered!'}
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            {activePool.length === 0 && !completedSummary
              ? 'No cards are currently due for spaced repetition review.'
              : `You answered ${finalStats.correct} of ${finalStats.total} prompts accurately and scheduled your next spaced-repetition intervals.`}
          </p>
          <div className="flex justify-center gap-3">
            {activePool.length > 0 && (
              <button
                onClick={() => {
                  clearStudyState(storageKey);
                  const reset: Record<string, number> = {};
                  activePool.forEach((c) => (reset[c.id] = 0));
                  setStageMap(reset);
                  setQueue(shuffleArray(activePool));
                  setTotalAnswered(0);
                  setTotalCorrect(0);
                  setTurnIndex(0);
                  setCompletedSummary(null);
                  setStartedAt(Date.now());
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Practice Again</span>
              </button>
            )}
            <button
              onClick={onExit}
              className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-6 py-2.5 text-sm font-semibold cursor-pointer apple-press"
            >
              Finish
            </button>
          </div>
        </div>
      </div>
    );
  }

  const promptText = question!.promptSide === 'term' ? currentCard.term : currentCard.definition;
  const promptLang = question!.promptSide === 'term' ? currentCard.term_lang || set.termLang : currentCard.def_lang || set.defLang;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isDueQueue ? 'Exit Due Review' : 'Exit Learn'}</span>
        </button>

        <div className="text-xs font-mono-num text-[var(--ink-muted)]">
          Mastered {masteredInSession} / {activePool.length} ({pct}%)
        </div>

        <button
          onClick={() => setShowOptions((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press ${
            showOptions
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border)] bg-[var(--surface)]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Options</span>
        </button>
      </div>

      {/* Progress Bar */}
      <div className="h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--sage)] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{ width: `${pct}%` }}
        />
      </div>

      {showOptions && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs animate-apple-view">
          <div>
            <div className="font-semibold text-[var(--ink)] mb-2">Answer With</div>
            <SegmentedControl
              size="sm"
              value={answerWith}
              onChange={(side) => {
                setAnswerWith(side);
                setFeedback(null);
              }}
              options={[
                { value: 'term', label: 'Term' },
                { value: 'definition', label: 'Definition' },
                { value: 'both', label: 'Both (Auto)' },
              ]}
            />
          </div>

          <div>
            <div className="font-semibold text-[var(--ink)] mb-2">Question Types</div>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableMcq}
                  disabled={enableMcq && enabledTypesCount <= 1}
                  onChange={(e) => setEnableMcq(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Multiple Choice
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableWritten}
                  disabled={enableWritten && enabledTypesCount <= 1}
                  onChange={(e) => setEnableWritten(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Written
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableTf}
                  disabled={enableTf && enabledTypesCount <= 1}
                  onChange={(e) => setEnableTf(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                True/False
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Question Card */}
      <div
        key={`${currentCard.id}-${question!.format}-${totalAnswered}`}
        className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 shadow-[var(--shadow-float)] space-y-6 animate-apple-card"
      >
        <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
          <span className="uppercase tracking-wider font-semibold">
            {question!.promptSide === 'definition' ? 'Definition' : 'Term'}
            {currentCard.set_title ? ` · ${currentCard.set_title}` : ''}
          </span>
          <div className="flex items-center gap-2">
            {currentCard.hint && (
              <button
                onClick={() => setShowHint((h) => !h)}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--surface-muted)] px-2.5 py-1 hover:text-[var(--ink)] cursor-pointer apple-press"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Hint
              </button>
            )}
            <button
              onClick={() => speakText(promptText, promptLang, ttsRate)}
              className="p-1.5 rounded-xl hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
              aria-label="Speak prompt"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="text-xl md:text-2xl font-medium text-[var(--ink)] leading-relaxed">
          <RichText text={promptText} />
        </div>

        {showHint && currentCard.hint && (
          <div className="rounded-xl bg-[var(--amber-soft)] text-[var(--amber)] px-4 py-2 text-xs font-medium">
            Hint: {currentCard.hint}
          </div>
        )}

        {/* Format Area */}
        {question!.format === 'mcq' && question!.options && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {question!.options.map((opt, idx) => {
              const expected = question!.answerSide === 'term' ? currentCard.term : currentCard.definition;
              let style =
                'border-[var(--border)] bg-[var(--surface-elevated)] hover:border-[var(--accent)] text-[var(--ink)]';
              if (feedback) {
                if (opt === expected) {
                  style = 'border-[var(--sage)] bg-[var(--sage-soft)] text-[var(--sage)]';
                } else if (opt === feedback.userPicked && !feedback.correct) {
                  style = 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] animate-apple-shake';
                } else {
                  style = 'border-[var(--border)] opacity-50';
                }
              }
              return (
                <button
                  key={idx}
                  disabled={Boolean(feedback)}
                  onClick={() => void handleMcqPick(opt)}
                  className={`rounded-2xl border p-4 text-left text-sm font-medium transition-all cursor-pointer flex items-start gap-3 apple-press ${style}`}
                >
                  <span className="font-mono-num text-xs rounded-md bg-[var(--surface)] border border-[var(--border)] px-2 py-0.5 shrink-0">
                    {idx + 1}
                  </span>
                  <span className="break-words">
                    <RichText text={opt} />
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {question!.format === 'tf' && (
          <div className="space-y-4 pt-2">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold mb-1">
                Proposed {question!.answerSide}
              </div>
              <div className="text-base font-semibold text-[var(--ink)]">
                <RichText text={question!.tfCandidate || ''} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[true, false].map((val, idx) => {
                let style =
                  'border-[var(--border)] bg-[var(--surface-elevated)] hover:border-[var(--accent)] text-[var(--ink)]';
                if (feedback) {
                  const isTruth = val === Boolean(question!.tfIsTrue);
                  if (isTruth) {
                    style = 'border-[var(--sage)] bg-[var(--sage-soft)] text-[var(--sage)]';
                  } else if (feedback.tfPicked === val && !feedback.correct) {
                    style = 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] animate-apple-shake';
                  } else {
                    style = 'border-[var(--border)] opacity-50';
                  }
                }
                return (
                  <button
                    key={String(val)}
                    disabled={Boolean(feedback)}
                    onClick={() => void handleTfPick(val)}
                    className={`rounded-2xl border py-3.5 px-4 text-sm font-semibold cursor-pointer flex items-center justify-center gap-2 transition-all apple-press ${style}`}
                  >
                    <span className="font-mono-num text-xs rounded-md bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5">
                      {idx + 1}
                    </span>
                    <span>{val ? 'True' : 'False'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {question!.format === 'written' && (
          <form onSubmit={handleWrittenSubmit} className="space-y-3 pt-2">
            <input
              type="text"
              autoFocus
              disabled={Boolean(feedback)}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={`Type the ${question!.answerSide}...`}
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3.5 text-base text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            {!feedback && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!typed.trim()}
                  className="rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
                >
                  Check Answer
                </button>
              </div>
            )}
          </form>
        )}

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-apple-view ${
              feedback.correct
                ? 'bg-[var(--sage-soft)] text-[var(--sage)]'
                : 'bg-[var(--danger-soft)] text-[var(--danger)]'
            }`}
          >
            <div className="flex items-start gap-3">
              {feedback.correct ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <div className="text-sm space-y-1">
                <div className="font-semibold">
                  {feedback.correct
                    ? feedback.semanticMatch
                      ? 'Correct! (Concept & phrasing matched)'
                      : feedback.typoForgiven
                      ? 'Correct! (Minor typo forgiven)'
                      : 'Nice work!'
                    : 'Not quite — review the answer:'}
                </div>
                {(!feedback.correct || feedback.typoForgiven || feedback.semanticMatch) && (
                  <div className="text-[var(--ink)]">
                    {feedback.correct ? 'Full wording: ' : 'Expected: '}
                    <strong>
                      <RichText text={feedback.expected} />
                    </strong>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!feedback.correct && (
                <button
                  type="button"
                  onClick={() => advanceNext(true)}
                  className="rounded-xl border border-current/30 px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-black/5 apple-press"
                >
                  Override: I was right
                </button>
              )}
              <button
                type="button"
                onClick={() => advanceNext(false)}
                className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-4 py-2 text-xs font-semibold cursor-pointer apple-press"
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
