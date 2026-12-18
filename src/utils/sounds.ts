let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export function setSoundEffectsEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

export function isSoundEffectsEnabled(): boolean {
  return soundEnabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType,
  peakGain: number
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Warm ascending chime when answering a card correctly.
 */
export function playCorrectSound(force = false): void {
  if (!soundEnabled && !force) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 523.25, 0, 0.16, 'sine', 0.14); // C5
  playTone(ctx, 659.25, 0.07, 0.2, 'triangle', 0.12); // E5
  playTone(ctx, 783.99, 0.13, 0.24, 'sine', 0.09); // G5
}

/**
 * Gentle low descending double-note when answering wrong.
 */
export function playWrongSound(force = false): void {
  if (!soundEnabled && !force) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 220.0, 0, 0.16, 'triangle', 0.14); // A3
  playTone(ctx, 164.81, 0.1, 0.24, 'sine', 0.15); // E3
}

/**
 * Celebratory major arpeggio on completing a study round or game.
 */
export function playCompleteSound(force = false): void {
  if (!soundEnabled && !force) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  playTone(ctx, 523.25, 0, 0.18, 'sine', 0.12); // C5
  playTone(ctx, 659.25, 0.08, 0.18, 'sine', 0.12); // E5
  playTone(ctx, 783.99, 0.16, 0.2, 'sine', 0.12); // G5
  playTone(ctx, 1046.5, 0.24, 0.34, 'triangle', 0.13); // C6
}
