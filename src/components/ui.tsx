import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

/**
 * Apple-style pill toggle switch.
 */
export function AppleSwitch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        checked ? 'bg-[var(--sage)]' : 'bg-[var(--border-strong)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.22)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

/**
 * Apple-style segmented control pill group.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
}: {
  options: Array<{ value: T; label: React.ReactNode }>;
  value: T;
  onChange: (val: T) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-1 gap-0.5">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-all duration-200 cursor-pointer apple-press ${
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-xs'
            } ${
              active
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[0_1px_3px_rgba(0,0,0,0.1)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0 no-print">
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertCircle : Info;
        const toneCls =
          t.tone === 'success'
            ? 'text-[var(--sage)]'
            : t.tone === 'error'
            ? 'text-[var(--danger)]'
            : 'text-[var(--accent)]';
        return (
          <div
            key={t.id}
            className="pointer-events-auto animate-apple-toast apple-glass flex items-center gap-3 rounded-2xl border border-[var(--glass-border)] px-4 py-3 shadow-[var(--shadow-float)] text-xs font-medium text-[var(--ink)]"
          >
            <Icon className={`w-4 h-4 shrink-0 ${toneCls}`} />
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="p-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  state,
  onClose,
}: {
  state: ConfirmState | null;
  onClose: () => void;
}) {
  if (!state) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 backdrop-blur-sm p-4 animate-apple-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-float)] space-y-4 animate-apple-modal"
      >
        <div className="space-y-1.5">
          <h3 className="text-lg font-semibold text-[var(--ink)]">{state.title}</h3>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">{state.message}</p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer apple-press"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const fn = state.onConfirm;
              onClose();
              void fn();
            }}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer apple-press ${
              state.destructive
                ? 'bg-[var(--danger)] hover:brightness-95'
                : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            {state.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
