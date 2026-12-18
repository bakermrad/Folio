import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Brain, CornerDownLeft, Plus, Search, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import type { Card, StudySet } from '../types';
import { RichText } from '../utils/renderRichText';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenSet: (setId: string) => void;
  onCreateSet: () => void;
  onStartDue: () => void;
  onOpenSmartNotes: () => void;
}

type PaletteAction = {
  id: string;
  run: () => void;
};

export function CommandPalette({
  open,
  onClose,
  onOpenSet,
  onCreateSet,
  onStartDue,
  onOpenSmartNotes,
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ sets: StudySet[]; cards: Card[] }>({ sets: [], cards: [] });
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults({ sets: [], cards: [] });
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!query.trim()) {
      setResults({ sets: [], cards: [] });
      setLoading(false);
      setActiveIdx(0);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      api
        .searchAll(query.trim())
        .then((res) => {
          if (!cancelled) {
            setResults(res);
            setActiveIdx(0);
          }
        })
        .catch(() => {
          if (!cancelled) setResults({ sets: [], cards: [] });
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, query]);

  const actions = useMemo<PaletteAction[]>(() => {
    if (!query.trim()) {
      return [
        { id: 'act-due', run: () => { onClose(); onStartDue(); } },
        { id: 'act-create', run: () => { onClose(); onCreateSet(); } },
        { id: 'act-notes', run: () => { onClose(); onOpenSmartNotes(); } },
      ];
    }
    const list: PaletteAction[] = [];
    for (const s of results.sets) {
      list.push({ id: `set-${s.id}`, run: () => { onClose(); onOpenSet(s.id); } });
    }
    for (const c of results.cards) {
      list.push({
        id: `card-${c.id}`,
        run: () => {
          onClose();
          if (c.set_id) onOpenSet(c.set_id);
        },
      });
    }
    return list;
  }, [onClose, onCreateSet, onOpenSet, onOpenSmartNotes, onStartDue, query, results.cards, results.sets]);

  useEffect(() => {
    const el = itemRefs.current[activeIdx];
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (actions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % actions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + actions.length) % actions.length);
    } else if (e.key === 'Enter') {
      const target = actions[activeIdx];
      if (target) {
        e.preventDefault();
        target.run();
      }
    }
  }

  const quickItems = [
    { id: 'act-due', label: 'Start Spaced Repetition Due Review', icon: Brain, color: 'text-[var(--accent)]', run: () => { onClose(); onStartDue(); } },
    { id: 'act-create', label: 'Create New Study Set', icon: Plus, color: 'text-[var(--sage)]', run: () => { onClose(); onCreateSet(); } },
    { id: 'act-notes', label: 'Open Smart Notes Generator', icon: Sparkles, color: 'text-[var(--amber)]', run: () => { onClose(); onOpenSmartNotes(); } },
  ];

  let flatCursor = 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 backdrop-blur-md pt-[11vh] px-4 animate-apple-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl rounded-3xl border border-[var(--glass-border)] apple-glass shadow-[var(--shadow-float)] overflow-hidden animate-apple-modal"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-4">
          <Search className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search sets, card terms, definitions, or jump to an action..."
            className="no-focus-ring flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] px-2 py-0.5 rounded-md hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] cursor-pointer apple-press"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-3 space-y-4">
          {!query.trim() && (
            <div className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Quick Actions
              </div>
              {quickItems.map((item, i) => {
                const Icon = item.icon;
                const isSelected = activeIdx === i;
                return (
                  <button
                    key={item.id}
                    ref={(el) => { itemRefs.current[i] = el; }}
                    onMouseEnter={() => setActiveIdx(i)}
                    onClick={item.run}
                    className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm text-left cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--ink)] font-semibold'
                        : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${item.color}`} />
                      <span>{item.label}</span>
                    </span>
                    {isSelected && <CornerDownLeft className="w-3.5 h-3.5 text-[var(--accent)]" />}
                  </button>
                );
              })}
            </div>
          )}

          {query.trim() && loading && (
            <div className="py-8 text-center text-xs text-[var(--ink-muted)]">Searching library...</div>
          )}

          {query.trim() && !loading && results.sets.length === 0 && results.cards.length === 0 && (
            <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
              No sets or cards matched “{query}”.
            </div>
          )}

          {results.sets.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Study Sets
              </div>
              {results.sets.map((s) => {
                const idx = flatCursor++;
                const isSelected = activeIdx === idx;
                return (
                  <button
                    key={s.id}
                    ref={(el) => { itemRefs.current[idx] = el; }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      onClose();
                      onOpenSet(s.id);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left cursor-pointer transition-colors ${
                      isSelected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink)] truncate">{s.title}</div>
                        {s.description && (
                          <div className="text-xs text-[var(--ink-muted)] truncate">{s.description}</div>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-mono-num text-[var(--ink-muted)] shrink-0 ml-2">
                      {s.cardCount ?? 0} terms
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {results.cards.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Matching Cards
              </div>
              {results.cards.map((c) => {
                const idx = flatCursor++;
                const isSelected = activeIdx === idx;
                return (
                  <button
                    key={c.id}
                    ref={(el) => { itemRefs.current[idx] = el; }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      onClose();
                      if (c.set_id) onOpenSet(c.set_id);
                    }}
                    className={`w-full rounded-xl px-3 py-2 text-left cursor-pointer space-y-0.5 transition-colors ${
                      isSelected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink)] truncate">
                        <RichText text={c.term} />
                      </span>
                      <span className="text-[11px] text-[var(--accent)] shrink-0 truncate max-w-[160px]">
                        {c.set_title}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] truncate">
                      <RichText text={c.definition} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-[var(--border)] px-5 py-2.5 text-[11px] text-[var(--ink-muted)] flex justify-between">
          <span>↑↓ Navigate · ↵ Open</span>
          <span className="font-mono-num">ESC to close</span>
        </div>
      </div>
    </div>
  );
}
