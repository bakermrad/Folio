import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Copy,
  Trash2,
  Edit3,
  BookOpen,
  Image as ImageIcon,
  Globe,
  Tag,
  FileUp,
  X,
} from 'lucide-react';
import type { StudySet, Folder } from '../types';

interface Props {
  sets: StudySet[];
  folders: Folder[];
  selectedFolderId: string;
  onSelectFolder: (folderId: string) => void;
  onOpenSet: (id: string) => void;
  onEditSet: (id: string) => void;
  onDuplicateSet: (id: string) => void;
  onDeleteSet: (id: string) => void;
  onCreateSet: () => void;
  onImportFile: (file: { name: string; content: string }) => void;
}

export function LibraryView({
  sets,
  folders,
  selectedFolderId,
  onSelectFolder,
  onOpenSet,
  onEditSet,
  onDuplicateSet,
  onDeleteSet,
  onCreateSet,
  onImportFile,
}: Props) {
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'title' | 'terms' | 'mastery'>('recent');

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    sets.forEach((s) => s.tags.forEach((t) => tagSet.add(t)));
    return Array.from(tagSet).sort();
  }, [sets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = sets.filter((s) => {
      if (selectedFolderId && !(s.folderIds || []).includes(selectedFolderId)) return false;
      if (selectedTag && !s.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    if (sortBy === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'terms') {
      sorted.sort((a, b) => (b.cardCount || 0) - (a.cardCount || 0));
    } else if (sortBy === 'mastery') {
      const pct = (s: StudySet) => (s.cardCount ? (s.masteredCount || 0) / s.cardCount : 0);
      sorted.sort((a, b) => pct(b) - pct(a));
    }
    return sorted;
  }, [sets, search, selectedTag, selectedFolderId, sortBy]);

  const hasFilters = Boolean(search.trim() || selectedTag || selectedFolderId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl md:text-4xl text-[var(--ink)]">Study Library</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            {filtered.length} {filtered.length === 1 ? 'study set' : 'study sets'} · Unlimited storage &amp; decks
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] px-4 py-2.5 text-sm font-semibold cursor-pointer apple-press shadow-xs">
            <FileUp className="w-4 h-4 text-[var(--accent)]" />
            <span>Import File</span>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.json,.md,text/csv,text/plain,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    onImportFile({ name: file.name, content: reader.result });
                  }
                };
                reader.readAsText(file);
                e.target.value = '';
              }}
            />
          </label>
          <button
            onClick={onCreateSet}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer apple-press shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Create Study Set</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, description, or tag..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
          />
        </div>

        <select
          value={selectedFolderId}
          onChange={(e) => onSelectFolder(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
        >
          <option value="">All Folders</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({f.set_count})
            </option>
          ))}
        </select>

        {allTags.length > 0 && (
          <select
            value={selectedTag}
            onChange={(e) => setSelectedTag(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="">All Tags</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>
                #{tag}
              </option>
            ))}
          </select>
        )}

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'recent' | 'title' | 'terms' | 'mastery')}
          aria-label="Sort study sets"
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
        >
          <option value="recent">Sort: Recent</option>
          <option value="title">Sort: A–Z</option>
          <option value="terms">Sort: Most Terms</option>
          <option value="mastery">Sort: Mastery %</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedTag('');
              onSelectFolder('');
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-12 text-center space-y-3">
          <BookOpen className="w-10 h-10 mx-auto text-[var(--ink-muted)]" />
          <h3 className="font-semibold text-lg text-[var(--ink)]">No study sets match your filter</h3>
          <p className="text-sm text-[var(--ink-muted)]">Try clearing your search or create a brand new deck.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((set) => {
            const total = set.cardCount || 0;
            const mastered = set.masteredCount || 0;
            const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;

            return (
              <div
                key={set.id}
                className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card hover:border-[var(--accent)]/50 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-xs text-[var(--ink-muted)]">
                      <span className="font-mono-num font-semibold text-[var(--ink)] bg-[var(--surface-muted)] px-2 py-0.5 rounded-md whitespace-nowrap">
                        {total} terms
                      </span>
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Globe className="w-3 h-3" />
                        {set.termLang.split('-')[0].toUpperCase()}→{set.defLang.split('-')[0].toUpperCase()}
                      </span>
                      {set.diagramImage && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--amber-soft)] text-[var(--amber)] px-2 py-0.5 font-medium whitespace-nowrap">
                          <ImageIcon className="w-3 h-3" />
                          Diagram
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => onEditSet(set.id)}
                        title="Edit set"
                        aria-label={`Edit ${set.title}`}
                        className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDuplicateSet(set.id)}
                        title="Duplicate set"
                        aria-label={`Duplicate ${set.title}`}
                        className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer apple-press"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteSet(set.id)}
                        title="Delete set"
                        aria-label={`Delete ${set.title}`}
                        className="p-1.5 rounded-lg hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer apple-press"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button onClick={() => onOpenSet(set.id)} className="text-left w-full cursor-pointer">
                    <h3 className="font-semibold text-lg text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
                      {set.title}
                    </h3>
                    {set.description && (
                      <p className="mt-1 text-xs text-[var(--ink-muted)] line-clamp-2">{set.description}</p>
                    )}
                  </button>

                  {set.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {set.tags.slice(0, 4).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(tag === selectedTag ? '' : tag)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] cursor-pointer transition-colors ${
                            tag === selectedTag
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink-muted)] hover:border-[var(--accent)]'
                          }`}
                        >
                          <Tag className="w-2.5 h-2.5" />
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex justify-between text-[11px] text-[var(--ink-muted)] mb-1">
                      <span>{mastered} mastered</span>
                      <span className="font-mono-num">{pct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--sage)] transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    onClick={() => onOpenSet(set.id)}
                    className="rounded-xl bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--accent)] hover:text-white px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0 apple-press"
                  >
                    Study
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
