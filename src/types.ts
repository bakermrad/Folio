export interface User {
  id: string;
  username: string;
  displayName: string;
  role: string;
}

export interface UserSettings {
  theme: 'light' | 'dark';
  daily_goal: number;
  smart_grading: number;
  sound_effects: number;
  tts_rate: number;
  ai_api_url: string;
  ai_api_key: string;
  ai_model: string;
}

export interface Card {
  id: string;
  set_id?: string;
  position?: number;
  term: string;
  definition: string;
  hint: string;
  term_image?: string;
  def_image?: string;
  term_audio?: string;
  def_audio?: string;
  diagram_x?: number | null;
  diagram_y?: number | null;
  starred?: number;
  box?: number; // 0 unseen, 1 learning, 2 familiar, 3 mastered
  correct_count?: number;
  wrong_count?: number;
  streak?: number;
  ease_factor?: number;
  interval_days?: number;
  next_review_at?: string | null;
  last_reviewed_at?: string | null;
  set_title?: string;
  term_lang?: string;
  def_lang?: string;
}

export interface StudySet {
  id: string;
  userId: string;
  authorName: string;
  title: string;
  description: string;
  termLang: string;
  defLang: string;
  tags: string[];
  diagramImage: string;
  shareSlug: string;
  isPublic: boolean;
  cardCount?: number;
  masteredCount?: number;
  starredCount?: number;
  folderIds?: string[];
  cards?: Card[];
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: string;
  name: string;
  description: string;
  color: string;
  set_count: number;
  created_at: string;
  updated_at: string;
}

export interface StudyGuide {
  id: string;
  title: string;
  source_text: string;
  summary_md: string;
  keyConcepts: { concept: string; explanation: string }[];
  linked_set_id: string | null;
  linked_set_title?: string | null;
  created_at: string;
}

export interface DashboardData {
  totalSets: number;
  totalCards: number;
  masteredCount: number;
  familiarCount: number;
  dueCount: number;
  todayStudied: number;
  dailyGoal: number;
  streak: number;
  heatmap: { day: string; count: number }[];
  recentSessions: {
    id: string;
    set_id: string;
    set_title: string;
    mode: string;
    score: number;
    total: number;
    duration_ms: number;
    created_at: string;
  }[];
  weakCards?: Card[];
}

export type StudyMode =
  | 'flashcards'
  | 'learn'
  | 'test'
  | 'match'
  | 'blast'
  | 'write'
  | 'diagram';
