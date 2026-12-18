import React, { useEffect, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { playCompleteSound } from '../utils/sounds';
import { loadStudyState, saveStudyState } from '../utils/studyProgress';

export function PomodoroPill() {
  const initialComputed = (() => {
    const saved = loadStudyState<{
      phase: 'focus' | 'break';
      secondsLeft: number;
      running: boolean;
      updatedAt: number;
    }>('pomodoro');
    if (!saved) return { phase: 'focus' as const, secondsLeft: 25 * 60, running: false };
    if (!saved.running) return saved;
    const elapsed = Math.floor((Date.now() - saved.updatedAt) / 1000);
    const rem = Math.max(0, saved.secondsLeft - elapsed);
    return {
      phase: saved.phase,
      secondsLeft: rem || (saved.phase === 'focus' ? 25 * 60 : 5 * 60),
      running: rem > 0,
    };
  })();

  const [phase, setPhase] = useState<'focus' | 'break'>(initialComputed.phase);
  const [secondsLeft, setSecondsLeft] = useState(initialComputed.secondsLeft);
  const [running, setRunning] = useState(initialComputed.running);

  useEffect(() => {
    saveStudyState('pomodoro', { phase, secondsLeft, running, updatedAt: Date.now() });
  }, [phase, secondsLeft, running]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    if (!running || secondsLeft > 0) return;
    playCompleteSound();
    const nextPhase = phase === 'focus' ? 'break' : 'focus';
    setPhase(nextPhase);
    setRunning(false);
    setSecondsLeft(nextPhase === 'focus' ? 25 * 60 : 5 * 60);
  }, [running, secondsLeft, phase]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  function togglePhase() {
    const next = phase === 'focus' ? 'break' : 'focus';
    setPhase(next);
    setRunning(false);
    setSecondsLeft(next === 'focus' ? 25 * 60 : 5 * 60);
  }

  return (
    <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs shadow-xs">
      <button
        type="button"
        onClick={togglePhase}
        title="Switch between 25m Focus and 5m Break"
        className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
      >
        {running && (
          <span
            className={`w-1.5 h-1.5 rounded-full animate-pulse ${
              phase === 'focus' ? 'bg-[var(--accent)]' : 'bg-[var(--sage)]'
            }`}
          />
        )}
        {phase === 'focus' ? (
          <Timer className="w-3.5 h-3.5 text-[var(--accent)]" />
        ) : (
          <Coffee className="w-3.5 h-3.5 text-[var(--sage)]" />
        )}
        <span className="capitalize">{phase}</span>
      </button>

      <span className="font-mono-num font-bold text-[var(--ink)] px-1">
        {mins}:{secs}
      </span>

      <button
        type="button"
        onClick={() => setRunning((r) => !r)}
        title={running ? 'Pause timer' : 'Start Pomodoro timer'}
        aria-label={running ? 'Pause timer' : 'Start timer'}
        className="p-1 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--ink)] cursor-pointer apple-press"
      >
        {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
      </button>
      <button
        type="button"
        onClick={() => {
          setRunning(false);
          setSecondsLeft(phase === 'focus' ? 25 * 60 : 5 * 60);
        }}
        title="Reset timer"
        aria-label="Reset timer"
        className="p-1 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] cursor-pointer apple-press"
      >
        <RotateCcw className="w-3 h-3" />
      </button>
    </div>
  );
}
