import React, { useEffect, useState } from 'react';
import { Save, Sun, Moon, Cpu, Volume2, Shield, Check, Music, Download, Upload } from 'lucide-react';
import { api } from '../api';
import type { User, UserSettings } from '../types';
import { playCorrectSound, playWrongSound } from '../utils/sounds';
import { AppleSwitch, SegmentedControl } from './ui';

interface Props {
  settings: UserSettings;
  user: User | null;
  authRequired: boolean;
  onSave: (next: UserSettings) => Promise<void>;
  onPreviewTheme?: (theme: 'light' | 'dark') => void;
  onRestored: () => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenAuthModal: () => void;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SettingsView({
  settings,
  user,
  authRequired,
  onSave,
  onPreviewTheme,
  onRestored,
  onLogout,
  onOpenAuthModal,
  onNotify,
}: Props) {
  const [form, setForm] = useState<UserSettings>(settings);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [restoreMsg, setRestoreMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSaving(true);
    try {
      await onSave(form);
      setSaved(true);
      onNotify?.('Preferences saved', 'success');
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save settings';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="font-editorial text-3xl md:text-4xl text-[var(--ink)]">Studio Settings</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Customize your study preferences, smart grading, audio rate, and optional self-hosted AI integration.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {errorMsg && (
          <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)] px-4 py-3 text-xs font-medium">
            {errorMsg}
          </div>
        )}

        {/* Appearance & Study */}
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-5">
          <h2 className="font-semibold text-base text-[var(--ink)]">Appearance &amp; Study Engine</h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">Studio Theme</p>
              <p className="text-xs text-[var(--ink-muted)]">Warm Paper (Light) or Obsidian Desk (Dark)</p>
            </div>
            <SegmentedControl
              value={form.theme}
              onChange={(theme) => {
                setForm({ ...form, theme });
                onPreviewTheme?.(theme);
              }}
              options={[
                { value: 'light', label: <><Sun className="w-3.5 h-3.5" /> Light</> },
                { value: 'dark', label: <><Moon className="w-3.5 h-3.5" /> Dark</> },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">Daily Study Goal</p>
              <p className="text-xs text-[var(--ink-muted)]">Target number of cards reviewed per day</p>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={5}
                max={100}
                step={5}
                value={form.daily_goal}
                onChange={(e) => setForm({ ...form, daily_goal: Number(e.target.value) })}
                className="apple-slider w-32 accent-[var(--accent)]"
              />
              <span className="font-mono-num text-sm font-semibold w-10 text-right">{form.daily_goal}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">Smart Grading (Typo &amp; Parenthesis Forgiveness)</p>
              <p className="text-xs text-[var(--ink-muted)]">
                Accept minor spelling typos, accent variations, and optional parenthetical notes in Learn &amp; Test.
              </p>
            </div>
            <AppleSwitch
              checked={Boolean(form.smart_grading)}
              onChange={(checked) => setForm({ ...form, smart_grading: checked ? 1 : 0 })}
              label="Smart Grading"
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
            <div className="flex items-start gap-2.5">
              <Music className="w-4 h-4 text-[var(--sage)] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-[var(--ink)]">Answer Audio Notes</p>
                <p className="text-xs text-[var(--ink-muted)]">
                  Play pleasant chime or gentle cue notes when answering correctly or incorrectly.
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playCorrectSound(true)}
                    className="rounded-lg bg-[var(--sage-soft)] text-[var(--sage)] px-2.5 py-1 text-[11px] font-semibold cursor-pointer apple-press"
                  >
                    Test Correct Note
                  </button>
                  <button
                    type="button"
                    onClick={() => playWrongSound(true)}
                    className="rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] px-2.5 py-1 text-[11px] font-semibold cursor-pointer apple-press"
                  >
                    Test Wrong Note
                  </button>
                </div>
              </div>
            </div>
            <AppleSwitch
              checked={Boolean(form.sound_effects)}
              onChange={(checked) => setForm({ ...form, sound_effects: checked ? 1 : 0 })}
              label="Answer Audio Notes"
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border)]">
            <div className="flex items-center gap-2.5">
              <Volume2 className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
              <div>
                <p className="text-sm font-medium text-[var(--ink)]">Text-to-Speech Speed</p>
                <p className="text-xs text-[var(--ink-muted)]">Audio playback speed across Flashcards &amp; Write</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={form.tts_rate}
                onChange={(e) => setForm({ ...form, tts_rate: Number(e.target.value) })}
                className="apple-slider w-32 accent-[var(--accent)]"
              />
              <span className="font-mono-num text-sm font-semibold w-10 text-right">{form.tts_rate.toFixed(1)}x</span>
            </div>
          </div>
        </div>

        {/* Optional AI Endpoint */}
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[var(--amber)]" />
            <h2 className="font-semibold text-base text-[var(--ink)]">Optional AI Endpoint (Smart Notes)</h2>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Folio’s Smart Notes parser works 100% offline with zero API keys. Optionally connect any OpenAI-compatible
            server (Ollama, vLLM, OpenRouter, OpenAI) to synthesize messy prose into flashcards.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">Base API URL</label>
              <input
                type="text"
                value={form.ai_api_url}
                onChange={(e) => setForm({ ...form, ai_api_url: e.target.value })}
                placeholder="https://api.openai.com/v1 or http://host.docker.internal:11434/v1"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">Model Name</label>
              <input
                type="text"
                value={form.ai_model}
                onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
                placeholder="gpt-4o-mini or llama3.2"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">API Key</label>
              <input
                type="password"
                value={form.ai_api_key}
                onChange={(e) => setForm({ ...form, ai_api_key: e.target.value })}
                placeholder="Optional bearer token (leave blank for offline heuristic mode)"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white px-5 py-2.5 text-sm font-semibold cursor-pointer apple-press shadow-sm"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : saved ? 'Saved!' : 'Save Preferences'}</span>
          </button>
        </div>
      </form>

      {/* Self-host & Account Status */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-card)] space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[var(--sage)]" />
            <h2 className="font-semibold text-base text-[var(--ink)]">Account &amp; Self-Hosting</h2>
          </div>
          <span className="text-xs rounded-full bg-[var(--surface-muted)] px-2.5 py-1 font-mono-num">
            AUTH_REQUIRED={String(authRequired)}
          </span>
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          Signed in as <strong>{user?.displayName || 'Guest'}</strong>
          {user?.username ? ` (@${user.username})` : ''}. All study sets, diagrams, media uploads, and progress are
          persisted in your local SQLite volume (<code>/app/data</code>).
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <a
            href="/api/backup"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold apple-press"
          >
            <Download className="w-3.5 h-3.5 text-[var(--sage)]" />
            <span>Download Full Backup (.json)</span>
          </a>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold cursor-pointer apple-press">
            <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Restore Backup (.json)</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  try {
                    const parsed = JSON.parse(String(reader.result || '{}'));
                    const res = await api.restoreBackup(parsed);
                    await onRestored();
                    setRestoreMsg({
                      text: `Restored ${res.restoredSets} study sets and ${res.restoredFolders} folders!`,
                      ok: true,
                    });
                  } catch {
                    setRestoreMsg({ text: 'Failed to restore backup: invalid JSON file.', ok: false });
                  }
                };
                reader.readAsText(file);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-semibold cursor-pointer apple-press"
          >
            Switch / Create Account
          </button>
          {user && user.id !== 'local' && (
            <button
              type="button"
              onClick={onLogout}
              className="rounded-xl border border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger-soft)] px-3.5 py-2 text-xs font-semibold cursor-pointer apple-press"
            >
              Sign Out
            </button>
          )}
        </div>
        {restoreMsg && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs font-medium ${
              restoreMsg.ok
                ? 'bg-[var(--sage-soft)] text-[var(--sage)]'
                : 'bg-[var(--danger-soft)] text-[var(--danger)]'
            }`}
          >
            {restoreMsg.text}
          </div>
        )}
      </div>
    </div>
  );
}
