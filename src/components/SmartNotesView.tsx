import React, { useState } from 'react';
import { Sparkles, FileText, Trash2, ArrowRight, Upload, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../api';
import type { StudyGuide } from '../types';
import { RichText } from '../utils/renderRichText';

interface Props {
  guides: StudyGuide[];
  onRefresh: () => Promise<void>;
  onOpenSet: (setId: string) => void;
  onConfirm?: (title: string, message: string, onConfirm: () => Promise<void>) => void;
}

const SAMPLE_NOTES = `# Cellular Respiration Overview
Glycolysis: Splits glucose into two pyruvate molecules in the cytosol, yielding 2 net ATP and 2 NADH.
Krebs Cycle: Also known as the citric acid cycle; oxidizes acetyl-CoA in the mitochondrial matrix.
Oxidative Phosphorylation: Uses the electron transport chain and chemiosmosis to generate ~28-32 ATP.
ATP Synthase: Rotary enzyme that harnesses the proton gradient to phosphorylate ADP into ATP.
Fermentation allows cells to regenerate {{NAD+}} without oxygen.`;

export function SmartNotesView({ guides, onRefresh, onOpenSet, onConfirm }: Props) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [createSet, setCreateSet] = useState(true);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setLoading(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await api.generateGuide({ title: title.trim() || undefined, text, createSet });
      setTitle('');
      setText('');
      setStatusMsg(
        `Created "${res.title}" (${res.usedAi ? 'AI-synthesized' : 'Offline Smart Parser'})${
          res.linkedSetId ? ' + linked Flashcard Set!' : ''
        }`
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate study guide');
    } finally {
      setLoading(false);
    }
  }

  function handleFileUpload(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setText(reader.result);
        if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsText(file);
  }

  async function doDelete(id: string) {
    try {
      await api.deleteGuide(id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete study guide');
    }
  }

  function handleDelete(g: StudyGuide) {
    if (onConfirm) {
      onConfirm('Delete Study Guide?', `Remove "${g.title}" from your saved study guides?`, () => doDelete(g.id));
    } else {
      void doDelete(g.id);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-editorial text-3xl md:text-4xl text-[var(--ink)]">Smart Notes &amp; Study Guides</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Paste lecture notes, markdown outlines, Q&amp;A pairs, or <code>{'{{cloze}}'}</code> sentences to generate
          structured study guides and flashcard decks automatically.
        </p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Optional guide title (auto-detected if blank)"
            className="flex-1 min-w-[240px] rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setText(SAMPLE_NOTES)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
            >
              Load Sample Notes
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload .txt / .md</span>
              <input
                type="file"
                accept=".txt,.md,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        <textarea
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste your class notes, definitions (Term: Definition), Q:/A: blocks, or {{cloze}} highlights..."
          className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={createSet}
              onChange={(e) => setCreateSet(e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4 rounded"
            />
            <span>Also create an interactive Flashcard Set from extracted concepts</span>
          </label>

          <button
            type="submit"
            disabled={loading || !text.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press shadow-sm"
          >
            <Sparkles className="w-4 h-4" />
            <span>{loading ? 'Generating...' : 'Generate Study Guide'}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] px-4 py-2.5 text-xs font-medium">
            {errorMsg}
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--sage-soft)] text-[var(--sage)] px-4 py-2.5 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
      </form>

      {/* Existing Guides */}
      <div className="space-y-4">
        <h2 className="font-editorial text-2xl text-[var(--ink)]">Saved Study Guides ({guides.length})</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {guides.map((g) => {
            const isExpanded = expandedId === g.id;
            const visibleConcepts = isExpanded ? g.keyConcepts : g.keyConcepts.slice(0, 5);
            return (
              <div
                key={g.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <h3 className="font-semibold text-base text-[var(--ink)] truncate">{g.title}</h3>
                    </div>
                    <button
                      onClick={() => handleDelete(g)}
                      aria-label={`Delete ${g.title}`}
                      className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer apple-press shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {g.keyConcepts.length > 0 && (
                    <div className="space-y-1.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)] p-3.5">
                      {visibleConcepts.map((kc, idx) => (
                        <div key={idx} className="text-xs leading-relaxed">
                          <span className="font-semibold text-[var(--ink)]">{kc.concept}: </span>
                          <span className="text-[var(--ink-muted)]">
                            <RichText text={kc.explanation} />
                          </span>
                        </div>
                      ))}
                      {g.keyConcepts.length > 5 && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : g.id)}
                          className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3 h-3" /> Show fewer
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3 h-3" /> Show all {g.keyConcepts.length} concepts
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)] font-mono-num">
                    {g.keyConcepts.length} concepts extracted
                  </span>
                  {g.linked_set_id && (
                    <button
                      onClick={() => onOpenSet(g.linked_set_id!)}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline cursor-pointer apple-press"
                    >
                      <span>Study Linked Deck</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
