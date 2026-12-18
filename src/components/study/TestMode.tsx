import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardCheck, Printer, RotateCcw, XCircle } from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { playCompleteSound, playWrongSound } from '../../utils/sounds';
import { clearStudyState, loadStudyState, saveStudyState, shuffleArray } from '../../utils/studyProgress';

interface Props {
  set: StudySet;
  cards: Card[];
  smartGrading: boolean;
  onExit: () => void;
  onProgressUpdated: () => void;
}

type QType = 'written' | 'mcq' | 'tf' | 'matching';

interface TestQuestion {
  id: string;
  card: Card;
  type: QType;
  prompt: string;
  expected: string;
  options?: string[];
  tfProposal?: string;
  tfIsTrue?: boolean;
}

export function TestMode({ set, cards, smartGrading, onExit, onProgressUpdated }: Props) {
  const storageKey = `test:${set.id}`;
  const cardIdSet = useMemo(() => new Set(cards.map((c) => c.id)), [cards]);

  const saved = useMemo(() => {
    const raw = loadStudyState<{
      count: number;
      useWritten: boolean;
      useMcq: boolean;
      useTf: boolean;
      useMatching: boolean;
      answerWith: 'term' | 'definition';
      questions: TestQuestion[];
      matchingChoices: string[];
      answers: Record<string, string>;
      results: Record<string, { correct: boolean; typoForgiven?: boolean }> | null;
    }>(storageKey);
    if (!raw) return null;
    if (raw.questions?.length && !raw.questions.every((q) => cardIdSet.has(q.card.id))) {
      return null;
    }
    return raw;
  }, [storageKey, cardIdSet]);

  const [count, setCount] = useState(() => saved?.count ?? Math.min(20, cards.length));
  const [useWritten, setUseWritten] = useState(() => saved?.useWritten ?? true);
  const [useMcq, setUseMcq] = useState(() => saved?.useMcq ?? true);
  const [useTf, setUseTf] = useState(() => saved?.useTf ?? true);
  const [useMatching, setUseMatching] = useState(() => saved?.useMatching ?? true);
  const [answerWith, setAnswerWith] = useState<'term' | 'definition'>(() => saved?.answerWith ?? 'term');
  const [seed, setSeed] = useState(1);
  const [useSavedQuestions, setUseSavedQuestions] = useState(() => Boolean(saved?.questions?.length));
  const [subsetCards, setSubsetCards] = useState<Card[] | null>(null);

  const [answers, setAnswers] = useState<Record<string, string>>(() => saved?.answers || {});
  const [results, setResults] = useState<Record<string, { correct: boolean; typoForgiven?: boolean }> | null>(
    () => saved?.results || null
  );
  const [submitting, setSubmitting] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());

  const activePool = subsetCards && subsetCards.length > 0 ? subsetCards : cards;

  const { questions, matchingChoices } = useMemo(() => {
    if (useSavedQuestions && saved?.questions?.length) {
      return { questions: saved.questions, matchingChoices: saved.matchingChoices || [] };
    }
    const enabled: QType[] = [];
    if (useMcq && activePool.length >= 2) enabled.push('mcq');
    if (useTf && activePool.length >= 2) enabled.push('tf');
    if (useMatching && activePool.length >= 3) enabled.push('matching');
    if (useWritten) enabled.push('written');
    if (enabled.length === 0) enabled.push('written');

    const picked = shuffleArray(activePool).slice(0, Math.max(1, Math.min(count, activePool.length)));
    const matchingSlice = enabled.includes('matching')
      ? picked.slice(0, Math.min(4, Math.max(3, Math.floor(picked.length / 3))))
      : [];
    const matchingIds = new Set(matchingSlice.map((c) => c.id));
    const nonMatchingTypes = enabled.filter((t) => t !== 'matching');
    const fallbackTypes: QType[] = nonMatchingTypes.length > 0 ? nonMatchingTypes : ['written'];

    let nonMatchIdx = 0;
    const qs: TestQuestion[] = picked.map((card, idx) => {
      const prompt = answerWith === 'term' ? card.definition : card.term;
      const expected = answerWith === 'term' ? card.term : card.definition;

      if (matchingIds.has(card.id)) {
        return { id: `${card.id}-${idx}`, card, type: 'matching', prompt, expected };
      }

      const type = fallbackTypes[nonMatchIdx++ % fallbackTypes.length];

      if (type === 'mcq') {
        const seen = new Set<string>([expected]);
        const distractors: string[] = [];
        for (const c of shuffleArray(cards)) {
          if (c.id === card.id) continue;
          const val = answerWith === 'term' ? c.term : c.definition;
          if (!seen.has(val)) {
            seen.add(val);
            distractors.push(val);
            if (distractors.length >= 3) break;
          }
        }
        return { id: `${card.id}-${idx}`, card, type, prompt, expected, options: shuffleArray([expected, ...distractors]) };
      }

      if (type === 'tf') {
        const isTrue = Math.random() < 0.5;
        const other = shuffleArray(cards).find((c) => {
          if (c.id === card.id) return false;
          const val = answerWith === 'term' ? c.term : c.definition;
          return val !== expected;
        });
        const proposal = isTrue || !other ? expected : answerWith === 'term' ? other.term : other.definition;
        return {
          id: `${card.id}-${idx}`,
          card,
          type,
          prompt,
          expected,
          tfProposal: proposal,
          tfIsTrue: proposal === expected,
        };
      }

      return { id: `${card.id}-${idx}`, card, type: 'written', prompt, expected };
    });

    const matchBank = shuffleArray(
      Array.from(new Set(qs.filter((q) => q.type === 'matching').map((q) => q.expected)))
    );

    return { questions: qs, matchingChoices: matchBank };
  }, [activePool, answerWith, cards, count, saved, seed, useMatching, useMcq, useSavedQuestions, useTf, useWritten]);

  useEffect(() => {
    saveStudyState(storageKey, {
      count,
      useWritten,
      useMcq,
      useTf,
      useMatching,
      answerWith,
      questions,
      matchingChoices,
      answers,
      results,
    });
  }, [
    storageKey,
    count,
    useWritten,
    useMcq,
    useTf,
    useMatching,
    answerWith,
    questions,
    matchingChoices,
    answers,
    results,
  ]);

  async function handleSubmitTest(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || results) return;
    setSubmitting(true);
    try {
      const gradedEntries = await Promise.all(
        questions.map(async (q) => {
          const userAns = answers[q.id] || '';
          let res: { correct: boolean; typoForgiven?: boolean };
          if (q.type === 'mcq' || q.type === 'matching') {
            res = { correct: userAns === q.expected };
          } else if (q.type === 'tf') {
            res = {
              correct: (userAns === 'true' || userAns === 'false') && (userAns === 'true') === Boolean(q.tfIsTrue),
            };
          } else {
            const r = await api.gradeAnswer(userAns, q.expected, smartGrading);
            res = { correct: r.correct, typoForgiven: r.typoForgiven };
          }
          await api.reviewCard(q.card.id, q.card.set_id || set.id, res.correct ? 2 : 0).catch(() => {});
          return [q.id, res] as const;
        })
      );

      const graded = Object.fromEntries(gradedEntries);
      const score = Object.values(graded).filter((r) => r.correct).length;

      setResults(graded);
      if (questions.length > 0 && score / questions.length >= 0.7) {
        playCompleteSound();
      } else {
        playWrongSound();
      }
      await api
        .recordSession({
          setId: set.id,
          mode: 'test',
          score,
          total: questions.length,
          durationMs: Date.now() - startedAt,
        })
        .catch(() => {});
      onProgressUpdated();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  }

  function overrideCorrect(q: TestQuestion) {
    if (!results) return;
    setResults((prev) => (prev ? { ...prev, [q.id]: { correct: true } } : prev));
    void api.reviewCard(q.card.id, q.card.set_id || set.id, 3).catch(() => {});
    onProgressUpdated();
  }

  function resetNewTest(missedOnly = false) {
    clearStudyState(storageKey);
    setUseSavedQuestions(false);
    if (missedOnly && results) {
      const missed = questions.filter((q) => !results[q.id]?.correct).map((q) => q.card);
      setSubsetCards(missed.length > 0 ? missed : null);
      if (missed.length > 0) setCount(missed.length);
    } else {
      setSubsetCards(null);
      setCount(Math.min(20, cards.length));
    }
    setAnswers({});
    setResults(null);
    setSeed((s) => s + 1);
    setStartedAt(Date.now());
  }

  const enabledTypesCount =
    (useMcq ? 1 : 0) + (useMatching ? 1 : 0) + (useWritten ? 1 : 0) + (useTf ? 1 : 0);

  const scoreCount = results ? Object.values(results).filter((r) => r.correct).length : 0;
  const scorePct = results ? Math.round((scoreCount / Math.max(1, questions.length)) * 100) : 0;
  const missedCount = results ? questions.length - scoreCount : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Test</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Test
          </button>
          <button
            type="button"
            onClick={() => resetNewTest(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Test
          </button>
        </div>
      </div>

      {/* Config / Result Banner */}
      {results ? (
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 shadow-[var(--shadow-float)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-apple-view">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">Test Score</div>
            <h2 className="font-editorial text-4xl text-[var(--ink)]">
              {scorePct}% · {scoreCount} / {questions.length}
            </h2>
            <p className="text-sm text-[var(--ink-muted)]">
              {scorePct >= 85
                ? 'Outstanding mastery! Your spaced-repetition intervals have been extended.'
                : 'Review the highlighted items below or retake only the questions you missed.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {missedCount > 0 && (
              <button
                onClick={() => resetNewTest(true)}
                className="rounded-xl border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-soft)] px-4 py-3 text-sm font-semibold cursor-pointer apple-press"
              >
                Retake {missedCount} Missed
              </button>
            )}
            <button
              onClick={() => resetNewTest(false)}
              className="rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-5 py-3 text-sm font-semibold cursor-pointer apple-press shadow-sm"
            >
              Take Another Test
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2">
              <span className="font-semibold text-[var(--ink-muted)]">Questions:</span>
              <input
                type="number"
                min={1}
                max={activePool.length}
                value={count}
                onChange={(e) => {
                  setUseSavedQuestions(false);
                  setCount(Math.max(1, Math.min(activePool.length, Number(e.target.value) || 1)));
                }}
                className="w-16 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 font-mono-num"
              />
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useMcq}
                disabled={useMcq && enabledTypesCount <= 1}
                onChange={(e) => {
                  setUseSavedQuestions(false);
                  setUseMcq(e.target.checked);
                }}
                className="accent-[var(--accent)]"
              />
              Multiple Choice
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useMatching}
                disabled={useMatching && enabledTypesCount <= 1}
                onChange={(e) => {
                  setUseSavedQuestions(false);
                  setUseMatching(e.target.checked);
                }}
                className="accent-[var(--accent)]"
              />
              Matching
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useWritten}
                disabled={useWritten && enabledTypesCount <= 1}
                onChange={(e) => {
                  setUseSavedQuestions(false);
                  setUseWritten(e.target.checked);
                }}
                className="accent-[var(--accent)]"
              />
              Written
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={useTf}
                disabled={useTf && enabledTypesCount <= 1}
                onChange={(e) => {
                  setUseSavedQuestions(false);
                  setUseTf(e.target.checked);
                }}
                className="accent-[var(--accent)]"
              />
              True/False
            </label>
          </div>

          <select
            value={answerWith}
            onChange={(e) => {
              setUseSavedQuestions(false);
              setAnswerWith(e.target.value as 'term' | 'definition');
            }}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium"
          >
            <option value="term">Answer with Term</option>
            <option value="definition">Answer with Definition</option>
          </select>
        </div>
      )}

      {/* Questions */}
      <form onSubmit={handleSubmitTest} className="space-y-4">
        {questions.map((q, idx) => {
          const res = results?.[q.id];
          return (
            <div
              key={q.id}
              className={`rounded-2xl border bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4 transition-colors ${
                res
                  ? res.correct
                    ? 'border-[var(--sage)]/50'
                    : 'border-[var(--danger)]/50'
                  : 'border-[var(--border)]'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                <span className="font-mono-num font-bold">
                  QUESTION {idx + 1} · {q.type.toUpperCase()}
                </span>
                {res && (
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      res.correct ? 'text-[var(--sage)]' : 'text-[var(--danger)]'
                    }`}
                  >
                    {res.correct ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                    {res.correct ? (res.typoForgiven ? 'Correct (typo forgiven)' : 'Correct') : 'Incorrect'}
                  </span>
                )}
              </div>

              <div className="text-lg font-medium text-[var(--ink)]">
                <RichText text={q.prompt} />
              </div>

              {q.type === 'mcq' && q.options && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, oi) => {
                    const selected = answers[q.id] === opt;
                    return (
                      <button
                        key={oi}
                        type="button"
                        disabled={Boolean(results)}
                        onClick={() => setAnswers((p) => ({ ...p, [q.id]: opt }))}
                        className={`rounded-xl border p-3 text-left text-sm transition-all cursor-pointer apple-press ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold'
                            : 'border-[var(--border)] bg-[var(--surface-elevated)] hover:border-[var(--ink-muted)]'
                        }`}
                      >
                        <RichText text={opt} />
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'tf' && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)] p-3 text-sm">
                    <span className="text-xs text-[var(--ink-muted)] block mb-0.5">Matches:</span>
                    <RichText text={q.tfProposal || ''} />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['true', 'false'] as const).map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={Boolean(results)}
                        onClick={() => setAnswers((p) => ({ ...p, [q.id]: val }))}
                        className={`rounded-xl border py-2.5 text-sm font-semibold capitalize cursor-pointer apple-press ${
                          answers[q.id] === val
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--surface-elevated)]'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {q.type === 'matching' && (
                <select
                  disabled={Boolean(results)}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
                >
                  <option value="">Select matching {answerWith}...</option>
                  {matchingChoices.map((choice, ci) => (
                    <option key={ci} value={choice}>
                      {String.fromCharCode(65 + ci)}. {choice}
                    </option>
                  ))}
                </select>
              )}

              {q.type === 'written' && (
                <input
                  type="text"
                  disabled={Boolean(results)}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                  placeholder={`Your ${answerWith}...`}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
              )}

              {res && !res.correct && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs">
                  <span className="text-[var(--ink)]">
                    Correct answer:{' '}
                    <strong>
                      <RichText text={q.expected} />
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => overrideCorrect(q)}
                    className="font-semibold text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Override: Mark Correct
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {!results && (
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white py-4 text-base font-semibold shadow-sm cursor-pointer inline-flex items-center justify-center gap-2 no-print apple-press"
          >
            <ClipboardCheck className="w-5 h-5" />
            <span>{submitting ? 'Grading Test...' : 'Submit Test'}</span>
          </button>
        )}
      </form>
    </div>
  );
}
