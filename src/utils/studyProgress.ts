import type { Card } from '../types';

const PREFIX = 'folio_progress_v1:';

export function saveStudyState<T>(key: string, data: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStudyState<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearStudyState(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Ignore
  }
}

/**
 * Rebuilds a Card[] array from persisted card IDs against the current source cards.
 * Returns null if none of the saved IDs exist anymore.
 */
export function hydrateCardsByIds(ids: string[] | undefined, sourceCards: Card[]): Card[] | null {
  if (!Array.isArray(ids) || ids.length === 0) return null;
  const byId = new Map(sourceCards.map((c) => [c.id, c]));
  const hydrated = ids.map((id) => byId.get(id)).filter((c): c is Card => Boolean(c));
  return hydrated.length > 0 ? hydrated : null;
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function previewNextInterval(card: Card | undefined, quality: 0 | 1 | 2 | 3): string {
  if (quality === 0) return '15m';
  const streak = (card?.streak || 0) + 1;
  const ease = card?.ease_factor || 2.5;
  const prevInterval = card?.interval_days || 0;
  let days: number;
  if (quality === 1) {
    days = prevInterval < 1 ? 0.5 : Math.max(1, Math.round(prevInterval * 1.2 * 10) / 10);
  } else if (quality === 2) {
    days = streak === 1 ? 1 : streak === 2 ? 3 : Math.round(prevInterval * ease * 10) / 10;
  } else {
    days = streak === 1 ? 3 : streak === 2 ? 6 : Math.round(prevInterval * ease * 1.3 * 10) / 10;
  }
  if (days < 1) return `${Math.round(days * 24)}h`;
  return `${days}d`;
}
