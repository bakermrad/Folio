import React, { useState } from 'react';
import { Folder as FolderIcon, Plus, Trash2, ArrowRight, Edit3, Check, X } from 'lucide-react';
import type { Folder } from '../types';

interface Props {
  folders: Folder[];
  onCreateFolder: (payload: { name: string; description: string; color: string }) => Promise<void>;
  onUpdateFolder: (id: string, payload: { name: string; description: string; color: string }) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onOpenFolderInLibrary: (folderId: string) => void;
}

const COLORS = ['#E04F33', '#1F8A5B', '#C97A16', '#2563EB', '#7C3AED', '#0F766E'];

export function FoldersView({
  folders,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onOpenFolderInLibrary,
}: Props) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState(COLORS[0]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await onCreateFolder({ name: name.trim(), description: description.trim(), color });
      setName('');
      setDescription('');
    } finally {
      setCreating(false);
    }
  }

  function startEdit(folder: Folder) {
    setEditingId(folder.id);
    setEditName(folder.name);
    setEditDesc(folder.description || '');
    setEditColor(folder.color || COLORS[0]);
  }

  async function saveEdit(id: string) {
    if (!editName.trim()) return;
    await onUpdateFolder(id, {
      name: editName.trim(),
      description: editDesc.trim(),
      color: editColor,
    });
    setEditingId(null);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-editorial text-3xl md:text-4xl text-[var(--ink)]">Folders &amp; Courses</h1>
        <p className="text-sm text-[var(--ink-muted)]">Organize unlimited study sets by semester, subject, or exam.</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] space-y-4"
      >
        <h2 className="text-sm font-semibold text-[var(--ink)]">Create a Folder</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Folder name (e.g. Organic Chemistry)"
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description..."
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Folder color ${c}`}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-all apple-press ${
                    color === c ? 'ring-2 ring-offset-2 ring-[var(--ink)] scale-105' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold cursor-pointer apple-press"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {folders.map((folder) => {
          const isEditing = editingId === folder.id;
          return (
            <div
              key={folder.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)] apple-card flex flex-col justify-between gap-4"
            >
              {isEditing ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Folder name"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm font-medium text-[var(--ink)]"
                  />
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs text-[var(--ink)]"
                  />
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditColor(c)}
                          className={`w-5 h-5 rounded-full cursor-pointer ${
                            editColor === c ? 'ring-2 ring-offset-1 ring-[var(--ink)]' : 'opacity-70'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--ink-muted)] cursor-pointer"
                        aria-label="Cancel edit"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveEdit(folder.id)}
                        className="p-1.5 rounded-lg bg-[var(--sage-soft)] text-[var(--sage)] hover:brightness-95 cursor-pointer"
                        aria-label="Save folder"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs"
                      style={{ backgroundColor: folder.color || '#E04F33' }}
                    >
                      <FolderIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-base text-[var(--ink)] truncate">{folder.name}</h3>
                      <p className="text-xs text-[var(--ink-muted)] mt-0.5 line-clamp-2">
                        {folder.description || 'No description'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => startEdit(folder)}
                      title="Edit folder"
                      aria-label={`Edit ${folder.name}`}
                      className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer apple-press"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => void onDeleteFolder(folder.id)}
                      title="Delete folder"
                      aria-label={`Delete ${folder.name}`}
                      className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer apple-press"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between">
                <span className="text-xs font-mono-num text-[var(--ink-muted)]">{folder.set_count} study sets</span>
                <button
                  onClick={() => onOpenFolderInLibrary(folder.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer apple-press"
                >
                  <span>View Sets</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
