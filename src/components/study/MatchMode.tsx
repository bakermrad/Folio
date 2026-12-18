import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RotateCcw, Timer, Trophy } from 'lucide-react';
import { api } from '../../api';
import type { Card, StudySet } from '../../types';
import { RichText } from '../../utils/renderRichText';
import { playCompleteSound, playCorrectSound, playWrongSound } from '../../utils/sounds';
import { clearStudyState, loadStudyState, saveStudyState, shuffleArray } from '../../utils/studyProgress';

interface Props {
  set: StudySet;
  cards: Card[];
  onExit: () => void;
  onProgressUpdated: () => void;
}

interface Tile {
  uid: string;
  cardId: string;
  side: 'term' | 'def';
  text: string;
}

export function MatchMode({ set, cards, onExit, onProgressUpdated }: Props) {
  const storageKey = `match:${set.id}`;
  const saved = useMemo(
    () =>
      loadStudyState<{
        tiles: Tile[];
        matchedCardIds: string[];
        penaltyMs: number;
        elapsedMs: number;
      }>(storageKey),
    [storageKey]
  );

  const [tiles, setTiles] = useState<Tile[]>(() => saved?.tiles || []);
  const [selected, setSelected] = useState<Tile | null>(null);
  const [matchedCardIds, setMatchedCardIds] = useState<string[]>(() => saved?.matchedCardIds || []);
  const [wrongPair, setWrongPair] = useState<[string, string] | null>(null);
  const [penaltyFlash, setPenaltyFlash] = useState(false);
  const [penaltyMs, setPenaltyMs] = useState(() => saved?.penaltyMs ?? 0);
  const [elapsedMs, setElapsedMs] = useState(() => saved?.elapsedMs ?? 0);
  const [startedAt, setStartedAt] = useState(() =>
    saved ? Date.now() - Math.max(0, saved.elapsedMs - saved.penaltyMs) : Date.now()
  );
  const [finished, setFinished] = useState(false);
  const [bestMs, setBestMs] = useState<number | null>(null);

  function initRound() {
    clearStudyState(storageKey);
    if (cards.length < 2) return;
    const picked = shuffleArray(cards).slice(0, Math.min(6, cards.length));
    const built: Tile[] = [];
    picked.forEach((c) => {
      built.push({ uid: `${c.id}-t`, cardId: c.id, side: 'term', text: c.term });
      built.push({ uid: `${c.id}-d`, cardId: c.id, side: 'def', text: c.definition });
    });
    setTiles(shuffleArray(built));
    setSelected(null);
    setMatchedCardIds([]);
    setWrongPair(null);
    setPenaltyMs(0);
    setElapsedMs(0);
    setStartedAt(Date.now());
    setFinished(false);
  }

  useEffect(() => {
    if (!saved?.tiles?.length) {
      initRound();
    }
    api
      .getLeaderboard(set.id)
      .then((lb) => {
        if (lb.matchTop[0]) setBestMs(lb.matchTop[0].duration_ms);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set.id]);

  useEffect(() => {
    if (finished || tiles.length === 0) return;
    saveStudyState(storageKey, { tiles, matchedCardIds, penaltyMs, elapsedMs });
  }, [storageKey, tiles, matchedCardIds, penaltyMs, elapsedMs, finished]);

  useEffect(() => {
    if (finished || cards.length < 2) return;
    const t = setInterval(() => {
      setElapsedMs(Date.now() - startedAt + penaltyMs);
    }, 50);
    return () => clearInterval(t);
  }, [finished, penaltyMs, startedAt, cards.length]);

  if (cards.length < 2) {
    return (
      <div className="max-w-lg mx-auto py-14 text-center space-y-4">
        <p className="text-sm text-[var(--ink-muted)]">Match mode needs at least 2 cards in the deck.</p>
        <button
          onClick={onExit}
          className="rounded-xl bg-[var(--ink)] text-[var(--bg)] px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press"
        >
          Back to Set
        </button>
      </div>
    );
  }

  async function handleTileClick(tile: Tile) {
    if (finished || matchedCardIds.includes(tile.cardId) || wrongPair) return;
    if (!selected) {
      setSelected(tile);
      return;
    }
    if (selected.uid === tile.uid) {
      setSelected(null);
      return;
    }

    if (selected.cardId === tile.cardId && selected.side !== tile.side) {
      const nextMatched = [...matchedCardIds, tile.cardId];
      setMatchedCardIds(nextMatched);
      setSelected(null);

      const totalPairs = tiles.length / 2;
      if (nextMatched.length === totalPairs) {
        clearStudyState(storageKey);
        playCompleteSound();
        const finalTime = Date.now() - startedAt + penaltyMs;
        setElapsedMs(finalTime);
        setFinished(true);
        if (bestMs === null || finalTime < bestMs) setBestMs(finalTime);
        await api
          .recordSession({
            setId: set.id,
            mode: 'match',
            score: totalPairs,
            total: totalPairs,
            durationMs: finalTime,
          })
          .catch(() => {});
        onProgressUpdated();
      } else {
        playCorrectSound();
      }
    } else {
      playWrongSound();
      setWrongPair([selected.uid, tile.uid]);
      setPenaltyMs((p) => p + 1000);
      setPenaltyFlash(true);
      setSelected(null);
      setTimeout(() => {
        setWrongPair(null);
        setPenaltyFlash(false);
      }, 420);
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Match</span>
        </button>

        <div className="flex items-center gap-3">
          {bestMs !== null && (
            <span className="inline-flex items-center gap-1 text-xs font-mono-num text-[var(--amber)] font-semibold">
              <Trophy className="w-3.5 h-3.5" />
              Best: {(bestMs / 1000).toFixed(2)}s
            </span>
          )}
          <div className="relative inline-flex items-center gap-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] px-3.5 py-1.5 font-mono-num text-base font-bold text-[var(--ink)] shadow-xs">
            <Timer className="w-4 h-4 text-[var(--accent)]" />
            <span>{(elapsedMs / 1000).toFixed(1)}s</span>
            {penaltyFlash && (
              <span className="ml-1 text-xs text-[var(--danger)] font-semibold animate-apple-view">+1.0s</span>
            )}
          </div>
        </div>

        <button
          onClick={initRound}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restart</span>
        </button>
      </div>

      {finished ? (
        <div className="max-w-lg mx-auto py-10 animate-apple-view">
          <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-float)] text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--amber-soft)] text-[var(--amber)] flex items-center justify-center">
              <Trophy className="w-7 h-7" />
            </div>
            <h2 className="font-editorial text-4xl text-[var(--ink)]">{(elapsedMs / 1000).toFixed(2)} seconds!</h2>
            <p className="text-sm text-[var(--ink-muted)]">
              {penaltyMs > 0 ? `Includes +${(penaltyMs / 1000).toFixed(0)}s mismatch penalty.` : 'Zero mistakes — clean sweep!'}
            </p>
            <div className="flex justify-center gap-3">
              <button
                onClick={initRound}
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {tiles.map((tile) => {
            const isMatched = matchedCardIds.includes(tile.cardId);
            const isSelected = selected?.uid === tile.uid;
            const isWrong = wrongPair?.includes(tile.uid);

            return (
              <button
                key={tile.uid}
                disabled={isMatched}
                tabIndex={isMatched ? -1 : 0}
                aria-hidden={isMatched}
                onClick={() => void handleTileClick(tile)}
                className={`min-h-[120px] rounded-2xl border p-4 text-center flex flex-col items-center justify-center transition-all duration-200 cursor-pointer select-none apple-press ${
                  isMatched
                    ? 'opacity-0 scale-90 pointer-events-none'
                    : isWrong
                    ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] animate-apple-shake'
                    : isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/30 scale-[1.02]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 shadow-[var(--shadow-card)] apple-card'
                }`}
              >
                <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  {tile.side === 'term' ? 'Term' : 'Definition'}
                </span>
                <div className="text-sm font-medium text-[var(--ink)] line-clamp-4 break-words">
                  <RichText text={tile.text} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
