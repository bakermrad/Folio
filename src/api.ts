import type { Card, DashboardData, Folder, StudyGuide, StudySet, User, UserSettings } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((errBody as { error?: string }).error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  authMe: () => request<{ authenticated: boolean; authRequired: boolean; user: User | null }>('/api/auth/me'),
  login: (username: string, password: string) =>
    request<{ user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  register: (username: string, displayName: string, password: string) =>
    request<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  dashboard: () => request<DashboardData>('/api/dashboard'),

  searchAll: (q: string) =>
    request<{ sets: StudySet[]; cards: Card[] }>(`/api/search?q=${encodeURIComponent(q)}`),

  quickAddCard: (setId: string, payload: { term: string; definition: string; hint?: string }) =>
    request<{ id: string }>(`/api/sets/${encodeURIComponent(setId)}/cards`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  restoreBackup: (backupData: unknown) =>
    request<{ restoredSets: number; restoredFolders: number }>('/api/restore', {
      method: 'POST',
      body: JSON.stringify(backupData),
    }),

  listSets: (q = '', folderId = '') => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (folderId) params.set('folderId', folderId);
    const qs = params.toString();
    return request<StudySet[]>(`/api/sets${qs ? `?${qs}` : ''}`);
  },
  getSet: (id: string) => request<StudySet>(`/api/sets/${encodeURIComponent(id)}`),
  getSharedSet: (slug: string) => request<StudySet>(`/api/sets/shared/${encodeURIComponent(slug)}`),
  createSet: (payload: unknown) =>
    request<{ id: string; shareSlug: string }>('/api/sets', { method: 'POST', body: JSON.stringify(payload) }),
  updateSet: (id: string, payload: unknown) =>
    request<{ ok: boolean }>(`/api/sets/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteSet: (id: string) => request<{ ok: boolean }>(`/api/sets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  duplicateSet: (id: string) =>
    request<{ id: string }>(`/api/sets/${encodeURIComponent(id)}/duplicate`, { method: 'POST' }),

  parseBulk: (text: string, termDelimiter: string, cardDelimiter: string, fileName = '') =>
    request<{
      title?: string;
      description?: string;
      detectedFormat: string;
      cards: { term: string; definition: string; hint?: string }[];
    }>('/api/parse-bulk', {
      method: 'POST',
      body: JSON.stringify({ text, termDelimiter, cardDelimiter, fileName }),
    }),

  getDueCards: (setId?: string) =>
    request<Card[]>(`/api/due${setId ? `?setId=${encodeURIComponent(setId)}` : ''}`),

  reviewCard: (cardId: string, setId: string, quality: 0 | 1 | 2 | 3) =>
    request<{ box: number; intervalDays: number; nextReviewAt: string }>('/api/progress/review', {
      method: 'POST',
      body: JSON.stringify({ cardId, setId, quality }),
    }),

  toggleStar: (cardId: string, setId: string, starred: boolean) =>
    request<{ starred: boolean }>('/api/progress/star', {
      method: 'POST',
      body: JSON.stringify({ cardId, setId, starred }),
    }),

  resetProgress: (setId: string) =>
    request<{ ok: boolean }>(`/api/progress/reset/${encodeURIComponent(setId)}`, { method: 'POST' }),

  gradeAnswer: (userAnswer: string, expected: string, smartGrading = true) =>
    request<{
      correct: boolean;
      exact: boolean;
      typoForgiven: boolean;
      semanticMatch?: boolean;
      similarity?: number;
      matchedVariant?: string;
    }>('/api/grade-answer', {
      method: 'POST',
      body: JSON.stringify({ userAnswer, expected, smartGrading }),
    }),

  recordSession: (payload: {
    setId: string;
    mode: string;
    score: number;
    total: number;
    durationMs: number;
    details?: Record<string, unknown>;
  }) => request<{ id: string }>('/api/sessions', { method: 'POST', body: JSON.stringify(payload) }),

  getLeaderboard: (setId: string) =>
    request<{
      matchTop: { duration_ms: number; created_at: string; display_name: string }[];
      blastTop: { score: number; created_at: string; display_name: string }[];
    }>(`/api/sets/${encodeURIComponent(setId)}/leaderboard`),

  listFolders: () => request<Folder[]>('/api/folders'),
  createFolder: (payload: { name: string; description: string; color: string }) =>
    request<{ id: string }>('/api/folders', { method: 'POST', body: JSON.stringify(payload) }),
  updateFolder: (id: string, payload: { name: string; description: string; color: string }) =>
    request<{ ok: boolean }>(`/api/folders/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteFolder: (id: string) => request<{ ok: boolean }>(`/api/folders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  folderMembership: (folderId: string, setId: string, action: 'add' | 'remove') =>
    request<{ ok: boolean }>(`/api/folders/${encodeURIComponent(folderId)}/sets`, {
      method: 'POST',
      body: JSON.stringify({ setId, action }),
    }),

  listGuides: () => request<StudyGuide[]>('/api/guides'),
  generateGuide: (payload: { text: string; title?: string; createSet?: boolean }) =>
    request<StudyGuide & { linkedSetId?: string | null; usedAi: boolean }>('/api/guides/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteGuide: (id: string) => request<{ ok: boolean }>(`/api/guides/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getSettings: () => request<UserSettings>('/api/settings'),
  saveSettings: (settings: UserSettings) =>
    request<{ ok: boolean }>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),

  uploadFile: async (file: File): Promise<{ url: string; filename: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ url: string; filename: string }>('/api/upload', { method: 'POST', body: fd });
  },
};
