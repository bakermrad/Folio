import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowLeftRight,
  FileText,
  FileUp,
  Image as ImageIcon,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Folder } from '../types';
import { LANGUAGE_OPTIONS } from '../utils/tts';
import { parseImportContent } from '../../server/importParser';
import { clearStudyState, loadStudyState, saveStudyState } from '../utils/studyProgress';

interface EditableCard {
  uid: string;
  id?: string;
  term: string;
  definition: string;
  hint: string;
  termImage: string;
  defImage: string;
  termAudio: string;
  defAudio: string;
  diagramX: number | null;
  diagramY: number | null;
}

interface Props {
  editSetId?: string | null;
  initialShowImport?: boolean;
  initialImportFile?: { name: string; content: string } | null;
  folders: Folder[];
  onCancel: () => void;
  onSaved: (setId: string) => void;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

const emptyCard = (): EditableCard => ({
  uid: makeUid(),
  term: '',
  definition: '',
  hint: '',
  termImage: '',
  defImage: '',
  termAudio: '',
  defAudio: '',
  diagramX: null,
  diagramY: null,
});

export function SetEditorView({
  editSetId,
  initialShowImport = false,
  initialImportFile = null,
  folders,
  onCancel,
  onSaved,
}: Props) {
  const initialParsed = useMemo(
    () =>
      initialImportFile
        ? parseImportContent(initialImportFile.content, 'auto', '\n', initialImportFile.name)
        : null,
    [initialImportFile]
  );

  const draftKey = `editor:${editSetId || 'new'}`;
  const savedDraft = useMemo(
    () =>
      initialImportFile
        ? null
        : loadStudyState<{
            title: string;
            description: string;
            termLang: string;
            defLang: string;
            tagsInput: string;
            folderIds: string[];
            diagramImage: string;
            cards: EditableCard[];
          }>(draftKey),
    [draftKey, initialImportFile]
  );

  const [restoredFromDraft, setRestoredFromDraft] = useState(() =>
    Boolean(savedDraft && (savedDraft.title || savedDraft.cards?.some((c) => c.term || c.definition)))
  );

  const [title, setTitle] = useState(
    () =>
      savedDraft?.title ??
      initialParsed?.title ??
      (initialImportFile ? initialImportFile.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : '')
  );
  const [description, setDescription] = useState(
    () => savedDraft?.description ?? initialParsed?.description ?? ''
  );
  const [termLang, setTermLang] = useState(() => savedDraft?.termLang || 'en-US');
  const [defLang, setDefLang] = useState(() => savedDraft?.defLang || 'en-US');
  const [tagsInput, setTagsInput] = useState(() => savedDraft?.tagsInput || '');
  const [folderIds, setFolderIds] = useState<string[]>(() => savedDraft?.folderIds || []);
  const [diagramImage, setDiagramImage] = useState(() => savedDraft?.diagramImage || '');
  const [cards, setCards] = useState<EditableCard[]>(() =>
    savedDraft?.cards?.length
      ? savedDraft.cards.map((c) => ({ ...c, uid: c.uid || c.id || makeUid() }))
      : [emptyCard(), emptyCard(), emptyCard()]
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [loadedFromServer, setLoadedFromServer] = useState(() => !editSetId);

  // Bulk import state
  const [showImport, setShowImport] = useState(initialShowImport || Boolean(initialImportFile));
  const [importText, setImportText] = useState(initialImportFile?.content || '');
  const [importFileName, setImportFileName] = useState(initialImportFile?.name || '');
  const [termDelim, setTermDelim] = useState('auto');
  const [customTermDelim, setCustomTermDelim] = useState('');
  const [cardDelim, setCardDelim] = useState('\n');
  const [dragActive, setDragActive] = useState(false);

  // Diagram pin placement state
  const [showDiagramEditor, setShowDiagramEditor] = useState(() => Boolean(savedDraft?.diagramImage));
  const [activePinCardIdx, setActivePinCardIdx] = useState<number>(0);

  function loadServerSet(id: string) {
    api
      .getSet(id)
      .then((s) => {
        setTitle(s.title);
        setDescription(s.description);
        setTermLang(s.termLang);
        setDefLang(s.defLang);
        setTagsInput(s.tags.join(', '));
        setFolderIds(s.folderIds || []);
        setDiagramImage(s.diagramImage || '');
        if (s.diagramImage) setShowDiagramEditor(true);
        setCards(
          (s.cards || []).map((c) => ({
            uid: c.id || makeUid(),
            id: c.id,
            term: c.term,
            definition: c.definition,
            hint: c.hint || '',
            termImage: c.term_image || '',
            defImage: c.def_image || '',
            termAudio: c.term_audio || '',
            defAudio: c.def_audio || '',
            diagramX: c.diagram_x ?? null,
            diagramY: c.diagram_y ?? null,
          }))
        );
        setLoadedFromServer(true);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load study set');
      });
  }

  useEffect(() => {
    if (!editSetId) return;
    if (savedDraft && (savedDraft.title || savedDraft.cards?.some((c) => c.term || c.definition))) {
      setLoadedFromServer(true);
      return;
    }
    loadServerSet(editSetId);
  }, [editSetId, savedDraft]);

  useEffect(() => {
    if (!loadedFromServer || initialImportFile) return;
    const hasContent = title.trim() || description.trim() || cards.some((c) => c.term.trim() || c.definition.trim());
    if (!hasContent) return;
    saveStudyState(draftKey, {
      title,
      description,
      termLang,
      defLang,
      tagsInput,
      folderIds,
      diagramImage,
      cards,
    });
  }, [
    draftKey,
    loadedFromServer,
    initialImportFile,
    title,
    description,
    termLang,
    defLang,
    tagsInput,
    folderIds,
    diagramImage,
    cards,
  ]);

  function discardDraft() {
    clearStudyState(draftKey);
    setRestoredFromDraft(false);
    if (editSetId) {
      loadServerSet(editSetId);
    } else {
      setTitle('');
      setDescription('');
      setTagsInput('');
      setFolderIds([]);
      setDiagramImage('');
      setCards([emptyCard(), emptyCard(), emptyCard()]);
    }
  }

  const effectiveTermDelim = termDelim === 'custom' ? customTermDelim || '\t' : termDelim;

  const importResult = useMemo(() => {
    if (!importText.trim()) return { detectedFormat: '', cards: [] };
    return parseImportContent(importText, effectiveTermDelim, cardDelim, importFileName);
  }, [importText, effectiveTermDelim, cardDelim, importFileName]);

  const importPreview = importResult.cards;

  function loadImportFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportFileName(file.name);
        setImportText(reader.result);
        setTermDelim('auto');
        setShowImport(true);
        const parsed = parseImportContent(reader.result, 'auto', cardDelim, file.name);
        if (!title.trim()) {
          const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          setTitle(parsed.title || baseName);
        }
        if (!description.trim() && parsed.description) {
          setDescription(parsed.description);
        }
      }
    };
    reader.readAsText(file);
  }

  async function handleImageUpload(file: File, onUrl: (url: string) => void) {
    setError('');
    setUploading(true);
    try {
      const res = await api.uploadFile(file);
      onUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setUploading(false);
    }
  }

  function applyFormat(idx: number, field: 'term' | 'definition', wrapLeft: string, wrapRight: string) {
    setCards((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, [field]: `${c[field]}${c[field] ? ' ' : ''}${wrapLeft}text${wrapRight}` } : c))
    );
  }

  function swapAllTermsAndDefs() {
    setCards((prev) =>
      prev.map((c) => ({
        ...c,
        term: c.definition,
        definition: c.term,
        termImage: c.defImage,
        defImage: c.termImage,
      }))
    );
    setTermLang(defLang);
    setDefLang(termLang);
  }

  function moveCard(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= cards.length) return;
    const copy = [...cards];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setCards(copy);
  }

  function handleDiagramClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!diagramImage || cards.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
    setCards((prev) =>
      prev.map((c, idx) => (idx === activePinCardIdx ? { ...c, diagramX: x, diagramY: y } : c))
    );
    if (activePinCardIdx < cards.length - 1) {
      setActivePinCardIdx(activePinCardIdx + 1);
    }
  }

  function handleApplyImport() {
    if (importPreview.length === 0) return;
    if (!title.trim() && importResult.title) {
      setTitle(importResult.title);
    }
    if (!description.trim() && importResult.description) {
      setDescription(importResult.description);
    }
    const imported: EditableCard[] = importPreview.map((p) => ({
      ...emptyCard(),
      term: p.term,
      definition: p.definition,
      hint: p.hint || '',
    }));
    setCards((prev) => {
      const nonEmpty = prev.filter((c) => c.term.trim() || c.definition.trim());
      return [...nonEmpty, ...imported];
    });
    setImportText('');
    setImportFileName('');
    setShowImport(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Please enter a title for your study set.');
      return;
    }
    const validCards = cards.filter((c) => c.term.trim() || c.definition.trim());
    if (validCards.length === 0) {
      setError('Add at least one card with a term and definition.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        termLang,
        defLang,
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        folderIds,
        diagramImage,
        cards: validCards.map(({ uid: _uid, ...rest }) => rest),
      };

      if (editSetId) {
        await api.updateSet(editSetId, payload);
        clearStudyState(draftKey);
        onSaved(editSetId);
      } else {
        const created = await api.createSet(payload);
        clearStudyState(draftKey);
        onSaved(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save set');
    } finally {
      setSaving(false);
    }
  }

  // Compute pin numbers consistently with SetDetailView and DiagramMode (1..N for pinned cards)
  const pinnedNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 1;
    for (const c of cards) {
      if (c.diagramX != null && c.diagramY != null) {
        map.set(c.uid, n++);
      }
    }
    return map;
  }, [cards]);

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-20">
      {/* Sticky Frosted Header */}
      <div className="sticky top-3 z-20 apple-glass rounded-2xl border border-[var(--glass-border)] px-4 py-3 shadow-[var(--shadow-card)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              clearStudyState(draftKey);
              onCancel();
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Cancel</span>
          </button>
          <h1 className="font-editorial text-2xl sm:text-3xl text-[var(--ink)]">
            {editSetId ? 'Edit Study Set' : 'Create Study Set'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport(!showImport)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer apple-press ${
              showImport
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <FileUp className="w-4 h-4 text-[var(--accent)]" />
            <span>Bulk Import</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDiagramEditor(!showDiagramEditor)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer apple-press ${
              showDiagramEditor
                ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <MapPin className="w-4 h-4 text-[var(--amber)]" />
            <span>Diagram</span>
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white px-5 py-2 text-sm font-semibold cursor-pointer apple-press shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : uploading ? 'Uploading...' : 'Save Set'}</span>
          </button>
        </div>
      </div>

      {restoredFromDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-4 py-2.5 text-xs text-[var(--amber)]">
          <span className="font-medium">Restored unsaved local draft from your previous session.</span>
          <button
            type="button"
            onClick={discardDraft}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Discard draft
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)] px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Set Metadata */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              Set Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='e.g. "AP Biology: Cell Organelles" or "Spanish Travel Verbs"'
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-base font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional study notes or chapter reference..."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              Term Language (TTS)
            </label>
            <select
              value={termLang}
              onChange={(e) => setTermLang(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              Definition Language (TTS)
            </label>
            <select
              value={defLang}
              onChange={(e) => setDefLang(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Biology, Midterm, Chapter 4"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] mb-1">
              Folders
            </label>
            <div className="flex flex-wrap gap-1.5">
              {folders.map((f) => {
                const active = folderIds.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      setFolderIds((prev) => (active ? prev.filter((id) => id !== f.id) : [...prev, f.id]))
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer border transition-all apple-press ${
                      active
                        ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                        : 'bg-[var(--surface-elevated)] border-[var(--border)] text-[var(--ink-muted)]'
                    }`}
                  >
                    {f.name}
                  </button>
                );
              })}
              {folders.length === 0 && (
                <span className="text-xs text-[var(--ink-muted)]">No folders created yet.</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bulk Import Drawer */}
      {showImport && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) loadImportFile(file);
          }}
          className={`rounded-3xl border bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4 transition animate-apple-view ${
            dragActive ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25' : 'border-[var(--accent)]/40'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-base text-[var(--ink)]">
                Import from File, Quizlet, CSV, TSV, or JSON
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Upload or drop a <code>.csv</code>, <code>.tsv</code>, <code>.txt</code>, <code>.json</code>, or{' '}
                <code>.md</code> file, or paste term-definition pairs below.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press">
                <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Import from File</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.json,.md,text/csv,text/plain,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) loadImportFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                aria-label="Close bulk import"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {importFileName && (
            <div className="flex items-center justify-between rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                Loaded file: <strong>{importFileName}</strong>
              </span>
              {importResult.detectedFormat && (
                <span className="rounded-md bg-[var(--sage-soft)] text-[var(--sage)] px-2 py-0.5 font-semibold">
                  {importResult.detectedFormat}
                </span>
              )}
            </div>
          )}

          <textarea
            rows={6}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              if (!e.target.value) setImportFileName('');
            }}
            placeholder={
              'Paste or drop a file here:\nMitochondria\tPowerhouse of the cell\nRibosome - Synthesizes proteins\nAtom: Smallest unit of matter'
            }
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3 text-sm font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-[var(--ink-muted)]">Between term &amp; def:</span>
                <select
                  value={termDelim}
                  onChange={(e) => setTermDelim(e.target.value)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1"
                >
                  <option value="auto">Auto-detect</option>
                  <option value={'\t'}>Tab</option>
                  <option value=",">Comma (CSV)</option>
                  <option value=" - ">Dash ( - )</option>
                  <option value=": ">Colon (: )</option>
                  <option value=";">Semicolon (;)</option>
                  <option value="custom">Custom</option>
                </select>
              </label>

              {termDelim === 'custom' && (
                <input
                  type="text"
                  value={customTermDelim}
                  onChange={(e) => setCustomTermDelim(e.target.value)}
                  placeholder="e.g. ::"
                  className="w-20 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 font-mono-num"
                />
              )}

              <label className="flex items-center gap-1.5">
                <span className="text-[var(--ink-muted)]">Between cards:</span>
                <select
                  value={cardDelim}
                  onChange={(e) => setCardDelim(e.target.value)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1"
                >
                  <option value={'\n'}>New line</option>
                  <option value=";">Semicolon</option>
                  <option value={'\n\n'}>Blank line</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              disabled={importPreview.length === 0}
              onClick={handleApplyImport}
              className="rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white px-4 py-2 text-xs font-semibold cursor-pointer apple-press"
            >
              Import {importPreview.length} {importPreview.length === 1 ? 'Card' : 'Cards'}
            </button>
          </div>

          {importText.trim() && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  Preview ({importPreview.length} {importPreview.length === 1 ? 'card' : 'cards'} detected)
                </span>
                {importResult.detectedFormat && (
                  <span className="text-[var(--ink-muted)]">Format: {importResult.detectedFormat}</span>
                )}
              </div>
              {importPreview.length === 0 ? (
                <p className="text-xs text-[var(--amber)]">
                  No term/definition pairs detected with the current delimiter. Try switching “Between term &amp; def” to
                  Auto-detect, Comma (CSV), Tab, Dash, or Colon.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-[var(--border)] text-xs">
                  {importPreview.slice(0, 50).map((item, i) => (
                    <div key={i} className="py-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <span className="font-semibold text-[var(--ink)] truncate">{item.term}</span>
                      <span className="text-[var(--ink-muted)] truncate">
                        {item.definition}
                        {item.hint ? ` · Hint: ${item.hint}` : ''}
                      </span>
                    </div>
                  ))}
                  {importPreview.length > 50 && (
                    <div className="pt-1.5 text-[var(--ink-muted)]">
                      +{importPreview.length - 50} more cards...
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Diagram / Image Occlusion Editor */}
      {showDiagramEditor && (
        <div className="rounded-3xl border border-[var(--amber)]/40 bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4 animate-apple-view">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-base text-[var(--ink)]">Interactive Diagram Pinning</h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Upload a diagram (anatomy, map, circuit, chart), pick a card below, and click on the image to drop its pin.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {diagramImage && (
                <button
                  type="button"
                  onClick={() => setDiagramImage('')}
                  className="rounded-xl border border-[var(--danger)]/35 text-[var(--danger)] hover:bg-[var(--danger-soft)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press"
                >
                  Remove Diagram
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold cursor-pointer apple-press">
                <Upload className="w-3.5 h-3.5" />
                <span>{diagramImage ? 'Replace Diagram' : 'Upload Diagram'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImageUpload(file, setDiagramImage);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {diagramImage && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div
                onClick={handleDiagramClick}
                className="lg:col-span-2 relative rounded-2xl overflow-hidden border border-[var(--border)] cursor-crosshair bg-[var(--surface-elevated)]"
              >
                <img src={diagramImage} alt="Diagram" className="w-full h-auto block select-none" />
                {cards.map((c, idx) =>
                  c.diagramX != null && c.diagramY != null ? (
                    <div
                      key={c.uid}
                      title={`Pin #${pinnedNumberMap.get(c.uid)}: ${c.term || '(untitled)'}`}
                      style={{ left: `${c.diagramX}%`, top: `${c.diagramY}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-white text-[11px] font-mono-num font-bold flex items-center justify-center shadow ring-2 ring-white transition-transform ${
                        activePinCardIdx === idx ? 'bg-[var(--sage)] scale-115' : 'bg-[var(--accent)]'
                      }`}
                    >
                      {pinnedNumberMap.get(c.uid)}
                    </div>
                  ) : null
                )}
              </div>

              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                <div className="text-xs font-semibold text-[var(--ink-muted)] mb-2">
                  Select card to place pin:
                </div>
                {cards.map((c, idx) => {
                  const pinNo = pinnedNumberMap.get(c.uid);
                  return (
                    <div key={c.uid} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActivePinCardIdx(idx)}
                        className={`flex-1 min-w-0 text-left rounded-xl px-3 py-2 text-xs flex items-center justify-between cursor-pointer border transition-colors ${
                          activePinCardIdx === idx
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] font-semibold'
                            : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink-muted)]'
                        }`}
                      >
                        <span className="truncate">
                          #{idx + 1} {c.term || '(untitled)'}
                        </span>
                        {pinNo && (
                          <span className="text-[10px] font-mono-num text-[var(--sage)] shrink-0 ml-2">
                            Pin {pinNo}
                          </span>
                        )}
                      </button>
                      {c.diagramX != null && (
                        <button
                          type="button"
                          onClick={() =>
                            setCards((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, diagramX: null, diagramY: null } : item))
                            )
                          }
                          title="Clear pin"
                          aria-label={`Clear pin for card ${idx + 1}`}
                          className="p-2 rounded-xl border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Cards Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--ink)]">
          Cards ({cards.length}) · Supports **bold**, *italic*, ==highlight==, `code`, and $LaTeX$
        </span>
        <button
          type="button"
          onClick={swapAllTermsAndDefs}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold cursor-pointer apple-press"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>Swap Terms &amp; Definitions</span>
        </button>
      </div>

      {/* Card Rows */}
      <div className="space-y-3">
        {cards.map((card, idx) => (
          <div
            key={card.uid}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 md:p-5 shadow-[var(--shadow-card)] space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <span className="font-mono-num text-xs font-bold text-[var(--ink-muted)]">CARD #{idx + 1}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => moveCard(idx, -1)}
                  disabled={idx === 0}
                  className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] disabled:opacity-30 cursor-pointer apple-press"
                  title="Move up"
                  aria-label="Move card up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveCard(idx, 1)}
                  disabled={idx === cards.length - 1}
                  className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] disabled:opacity-30 cursor-pointer apple-press"
                  title="Move down"
                  aria-label="Move card down"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCards((prev) => prev.filter((_, i) => i !== idx))}
                  disabled={cards.length <= 1}
                  className="p-1.5 rounded-lg hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-30 cursor-pointer apple-press"
                  title="Delete card"
                  aria-label="Delete card"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Term */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Term
                  </label>
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => applyFormat(idx, 'term', '**', '**')}
                      className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-bold cursor-pointer"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => applyFormat(idx, 'term', '$', '$')}
                      className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-mono-num cursor-pointer"
                    >
                      $x$
                    </button>
                    <label className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] cursor-pointer inline-flex items-center gap-1">
                      <ImageIcon className="w-3 h-3" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void handleImageUpload(f, (url) =>
                              setCards((p) => p.map((c, i) => (i === idx ? { ...c, termImage: url } : c)))
                            );
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={card.term}
                  onChange={(e) =>
                    setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, term: e.target.value } : c)))
                  }
                  placeholder="Enter term..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
                {card.termImage && (
                  <div className="flex items-center gap-2">
                    <img src={card.termImage} alt="" className="h-12 rounded border border-[var(--border)]" />
                    <button
                      type="button"
                      onClick={() =>
                        setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, termImage: '' } : c)))
                      }
                      className="text-xs text-[var(--danger)] cursor-pointer"
                    >
                      Remove image
                    </button>
                  </div>
                )}
              </div>

              {/* Definition */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Definition
                  </label>
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => applyFormat(idx, 'definition', '**', '**')}
                      className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-bold cursor-pointer"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => applyFormat(idx, 'definition', '==', '==')}
                      className="px-1.5 py-0.5 rounded bg-[var(--amber-soft)] cursor-pointer"
                    >
                      HL
                    </button>
                    <button
                      type="button"
                      onClick={() => applyFormat(idx, 'definition', '$', '$')}
                      className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-mono-num cursor-pointer"
                    >
                      $x$
                    </button>
                    <label className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] cursor-pointer inline-flex items-center gap-1">
                      <ImageIcon className="w-3 h-3" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void handleImageUpload(f, (url) =>
                              setCards((p) => p.map((c, i) => (i === idx ? { ...c, defImage: url } : c)))
                            );
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={card.definition}
                  onChange={(e) =>
                    setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, definition: e.target.value } : c)))
                  }
                  placeholder="Enter definition..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
                {card.defImage && (
                  <div className="flex items-center gap-2">
                    <img src={card.defImage} alt="" className="h-12 rounded border border-[var(--border)]" />
                    <button
                      type="button"
                      onClick={() =>
                        setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, defImage: '' } : c)))
                      }
                      className="text-xs text-[var(--danger)] cursor-pointer"
                    >
                      Remove image
                    </button>
                  </div>
                )}
              </div>
            </div>

            <input
              type="text"
              value={card.hint}
              onChange={(e) =>
                setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, hint: e.target.value } : c)))
              }
              placeholder="Optional memory hint or mnemonic..."
              className="w-full rounded-xl border border-[var(--border)] bg-transparent px-3 py-1.5 text-xs text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setCards((prev) => [...prev, emptyCard()])}
        className="w-full rounded-2xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] bg-[var(--surface)] py-4 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer flex items-center justify-center gap-2 apple-press"
      >
        <Plus className="w-4 h-4" />
        <span>Add Another Card</span>
      </button>
    </form>
  );
}
