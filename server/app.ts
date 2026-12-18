import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { nanoid } from 'nanoid';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { config, uploadsDir } from './config.js';
import { calculateNextReview, gradeWrittenAnswer } from './sm2.js';
import { generateGuideWithOptionalAI } from './smartNotes.js';
import { parseImportContent } from './importParser.js';

function paramStr(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

function escapeLike(str: string): string {
  return str.replace(/[\\%_]/g, '\\$&');
}

function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
}

function safeDownloadSlug(raw: unknown, fallback: string): string {
  const s = String(raw || fallback || 'export').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return s || 'export';
}

function cookieOptions(req: Request) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isHttps,
    maxAge: 30 * 86400000,
    path: '/',
  };
}

interface AuthedRequest extends Request {
  user?: {
    id: string;
    username: string;
    displayName: string;
    role: string;
  };
}

export function createApp(db: DatabaseSync, customUploadsDir = uploadsDir) {
  const app = express();
  fs.mkdirSync(customUploadsDir, { recursive: true });

  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());
  app.use(
    '/uploads',
    (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:;");
      next();
    },
    express.static(customUploadsDir)
  );

  // Multer storage for card images, diagrams, and audio
  const allowedExts = new Set([
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.svg',
    '.mp3',
    '.wav',
    '.ogg',
    '.m4a',
    '.webm',
  ]);
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, customUploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = allowedExts.has(ext) ? ext : '.bin';
      cb(null, `${nanoid(12)}${safeExt}`);
    },
  });
  const upload = multer({
    storage,
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (allowedExts.has(ext)) cb(null, true);
      else cb(new Error('Unsupported media file type'));
    },
  });

  function lookupSessionUser(token: string | undefined) {
    if (!token) return null;
    const session = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.role, s.expires_at
         FROM sessions s JOIN users u ON s.user_id = u.id
         WHERE s.token = ?`
      )
      .get(token) as
      | { id: string; username: string; display_name: string; role: string; expires_at: string }
      | undefined;

    if (!session) return null;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return {
      id: session.id,
      username: session.username,
      displayName: session.display_name,
      role: session.role,
    };
  }

  function pruneExpiredSessions() {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  }

  function getAccessibleSet(setId: string, userId: string): Record<string, SQLInputValue> | undefined {
    return db
      .prepare(
        `SELECT s.*, u.display_name as author_name
         FROM study_sets s JOIN users u ON s.user_id = u.id
         WHERE s.id = ? AND (s.user_id = ? OR s.is_public = 1)`
      )
      .get(setId, userId) as Record<string, SQLInputValue> | undefined;
  }

  // Auth middleware
  function resolveUser(req: AuthedRequest, res: Response, next: NextFunction) {
    const token = req.cookies?.folio_session as string | undefined;
    const sessionUser = lookupSessionUser(token);
    if (sessionUser) {
      req.user = sessionUser;
      return next();
    }

    if (config.authRequired) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    // Single-user / instant self-hosted default profile
    const local = db
      .prepare('SELECT id, username, display_name, role FROM users WHERE id = ?')
      .get('local') as { id: string; username: string; display_name: string; role: string } | undefined;

    if (local) {
      req.user = {
        id: local.id,
        username: local.username,
        displayName: local.display_name,
        role: local.role,
      };
    } else {
      res.status(500).json({ error: 'Default local user missing' });
      return;
    }
    next();
  }

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    const row = db.prepare('SELECT COUNT(*) as sets FROM study_sets').get() as { sets: number };
    res.json({ status: 'ok', sets: row.sets, authRequired: config.authRequired });
  });

  // Auth endpoints
  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const token = req.cookies?.folio_session as string | undefined;
    const sessionUser = lookupSessionUser(token);
    if (sessionUser) {
      res.json({ authenticated: true, authRequired: config.authRequired, user: sessionUser });
      return;
    }

    if (config.authRequired) {
      res.json({ authenticated: false, authRequired: true, user: null });
      return;
    }

    const local = db
      .prepare('SELECT id, username, display_name, role FROM users WHERE id = ?')
      .get('local') as { id: string; username: string; display_name: string; role: string };

    res.json({
      authenticated: true,
      authRequired: false,
      user: {
        id: local.id,
        username: local.username,
        displayName: local.display_name,
        role: local.role,
      },
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const { username, displayName, password } = req.body as {
      username?: string;
      displayName?: string;
      password?: string;
    };
    const cleanUser = (username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,40}$/.test(cleanUser)) {
      res.status(400).json({ error: 'Username must be 2-40 characters (letters, numbers, ., _, -)' });
      return;
    }
    if (!password || password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters' });
      return;
    }

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser);
    if (exists) {
      res.status(409).json({ error: 'Username already exists' });
      return;
    }

    const id = nanoid(10);
    const now = new Date().toISOString();
    const hash = bcrypt.hashSync(password, 10);
    const cleanDisplay = (displayName || cleanUser).trim().slice(0, 60) || cleanUser;

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, 'member', ?)`
      ).run(id, cleanUser, cleanDisplay, hash, now);
      db.prepare(`INSERT INTO user_settings (user_id) VALUES (?)`).run(id);

      const token = nanoid(32);
      const expires = new Date(Date.now() + 30 * 86400000).toISOString();
      db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
        token,
        id,
        expires,
        now
      );
      db.exec('COMMIT');

      res.cookie('folio_session', token, cookieOptions(req));
      res.json({ user: { id, username: cleanUser, displayName: cleanDisplay, role: 'member' } });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body as { username?: string; password?: string };
    const cleanUser = (username || '').trim().toLowerCase();
    const user = db
      .prepare('SELECT id, username, display_name, password_hash, role FROM users WHERE username = ?')
      .get(cleanUser) as
      | { id: string; username: string; display_name: string; password_hash: string; role: string }
      | undefined;

    if (!user || !user.password_hash || !bcrypt.compareSync(password || '', user.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    pruneExpiredSessions();
    const token = nanoid(32);
    const now = new Date().toISOString();
    const expires = new Date(Date.now() + 30 * 86400000).toISOString();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
      token,
      user.id,
      expires,
      now
    );

    res.cookie('folio_session', token, cookieOptions(req));
    res.json({ user: { id: user.id, username: user.username, displayName: user.display_name, role: user.role } });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = req.cookies?.folio_session as string | undefined;
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    res.clearCookie('folio_session', { path: '/' });
    res.json({ ok: true });
  });

  // Public shared set view (before auth wall)
  app.get('/api/sets/shared/:slug', (req, res) => {
    const set = db
      .prepare(
        `SELECT s.*, u.display_name as author_name
         FROM study_sets s JOIN users u ON s.user_id = u.id
         WHERE s.share_slug = ? AND s.is_public = 1`
      )
      .get(paramStr(req.params.slug)) as Record<string, unknown> | undefined;

    if (!set) {
      res.status(404).json({ error: 'Shared study set not found' });
      return;
    }

    const cards = db.prepare('SELECT * FROM cards WHERE set_id = ? ORDER BY position ASC').all(set.id as string);
    res.json({ ...formatSet(set), cards });
  });

  // Everything below requires resolved user
  app.use('/api', resolveUser);

  // Upload image/audio
  app.post('/api/upload', upload.single('file'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }
    if (path.extname(req.file.filename).toLowerCase() === '.svg') {
      const filePath = path.join(customUploadsDir, req.file.filename);
      const rawSvg = fs.readFileSync(filePath, 'utf8');
      fs.writeFileSync(filePath, sanitizeSvg(rawSvg), 'utf8');
    }
    res.json({ url: `/uploads/${req.file.filename}`, filename: req.file.originalname });
  });

  // Settings
  app.get('/api/settings', (req: AuthedRequest, res) => {
    const row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id) as
      | Record<string, unknown>
      | undefined;
    res.json(
      row
        ? { sound_effects: 1, ...row }
        : {
            theme: 'light',
            daily_goal: 20,
            smart_grading: 1,
            sound_effects: 1,
            tts_rate: 1.0,
            ai_api_url: '',
            ai_api_key: '',
            ai_model: '',
          }
    );
  });

  app.put('/api/settings', (req: AuthedRequest, res) => {
    const { theme, daily_goal, smart_grading, sound_effects, tts_rate, ai_api_url, ai_api_key, ai_model } =
      req.body as Record<string, unknown>;

    const cleanAiUrl = String(ai_api_url || '').trim();
    if (cleanAiUrl && !/^https?:\/\//i.test(cleanAiUrl)) {
      res.status(400).json({ error: 'AI Base API URL must start with http:// or https://' });
      return;
    }
    const clampedGoal = Math.min(500, Math.max(1, Math.round(Number(daily_goal) || 20)));
    const clampedRate = Math.min(2.0, Math.max(0.5, Math.round((Number(tts_rate) || 1.0) * 10) / 10));

    db.prepare(
      `INSERT INTO user_settings (user_id, theme, daily_goal, smart_grading, sound_effects, tts_rate, ai_api_url, ai_api_key, ai_model)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         theme = excluded.theme,
         daily_goal = excluded.daily_goal,
         smart_grading = excluded.smart_grading,
         sound_effects = excluded.sound_effects,
         tts_rate = excluded.tts_rate,
         ai_api_url = excluded.ai_api_url,
         ai_api_key = excluded.ai_api_key,
         ai_model = excluded.ai_model`
    ).run(
      req.user!.id,
      theme === 'dark' ? 'dark' : 'light',
      clampedGoal,
      smart_grading ? 1 : 0,
      sound_effects === undefined || sound_effects ? 1 : 0,
      clampedRate,
      cleanAiUrl,
      String(ai_api_key || '').trim(),
      String(ai_model || '').trim()
    );
    res.json({ ok: true });
  });

  // Dashboard analytics
  app.get('/api/dashboard', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const nowIso = new Date().toISOString();

    const totalSets = (
      db.prepare('SELECT COUNT(*) as c FROM study_sets WHERE user_id = ? OR is_public = 1').get(userId) as { c: number }
    ).c;

    const totalCards = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM cards c
           JOIN study_sets s ON c.set_id = s.id
           WHERE s.user_id = ? OR s.is_public = 1`
        )
        .get(userId) as { c: number }
    ).c;

    const masteredCount = (
      db.prepare('SELECT COUNT(*) as c FROM card_progress WHERE user_id = ? AND box = 3').get(userId) as { c: number }
    ).c;

    const familiarCount = (
      db.prepare('SELECT COUNT(*) as c FROM card_progress WHERE user_id = ? AND box IN (1, 2)').get(userId) as {
        c: number;
      }
    ).c;

    const dueCount = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM cards c
           JOIN study_sets s ON c.set_id = s.id
           LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
           WHERE (s.user_id = ? OR s.is_public = 1)
             AND (p.next_review_at IS NULL OR p.next_review_at <= ?)`
        )
        .get(userId, userId, nowIso) as { c: number }
    ).c;

    // Daily activity over last 70 days for heatmap & streak
    const sessions = db
      .prepare(
        `SELECT substr(created_at, 1, 10) as day, COUNT(*) as sessions, COALESCE(SUM(total), 0) as items
         FROM study_sessions
         WHERE user_id = ?
         GROUP BY day
         ORDER BY day DESC
         LIMIT 90`
      )
      .all(userId) as Array<{ day: string; sessions: number; items: number }>;

    const reviewDays = db
      .prepare(
        `SELECT substr(last_reviewed_at, 1, 10) as day, COUNT(*) as reviews
         FROM card_progress
         WHERE user_id = ? AND last_reviewed_at IS NOT NULL
         GROUP BY day`
      )
      .all(userId) as Array<{ day: string; reviews: number }>;

    const dayActivity = new Map<string, number>();
    for (const s of sessions) {
      dayActivity.set(s.day, (dayActivity.get(s.day) || 0) + Math.max(1, s.items));
    }
    for (const r of reviewDays) {
      dayActivity.set(r.day, (dayActivity.get(r.day) || 0) + r.reviews);
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayStudied = dayActivity.get(todayStr) || 0;

    // Streak calculation
    let streak = 0;
    const cursor = new Date();
    if (!dayActivity.has(todayStr)) {
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    while (dayActivity.has(cursor.toISOString().slice(0, 10))) {
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }

    const recentSessions = db
      .prepare(
        `SELECT ss.*, st.title as set_title
         FROM study_sessions ss
         JOIN study_sets st ON ss.set_id = st.id
         WHERE ss.user_id = ?
         ORDER BY ss.created_at DESC
         LIMIT 6`
      )
      .all(userId);

    const settings = db.prepare('SELECT daily_goal FROM user_settings WHERE user_id = ?').get(userId) as
      | { daily_goal: number }
      | undefined;

    const weakCards = db
      .prepare(
        `SELECT c.*, s.title as set_title, s.term_lang, s.def_lang,
           p.wrong_count, p.correct_count, p.box, p.starred
         FROM card_progress p
         JOIN cards c ON p.card_id = c.id
         JOIN study_sets s ON c.set_id = s.id
         WHERE p.user_id = ? AND p.wrong_count > 0 AND p.box < 3
         ORDER BY p.wrong_count DESC, p.last_reviewed_at DESC
         LIMIT 12`
      )
      .all(userId);

    res.json({
      totalSets,
      totalCards,
      masteredCount,
      familiarCount,
      dueCount,
      todayStudied,
      dailyGoal: settings?.daily_goal || 20,
      streak,
      heatmap: Array.from(dayActivity.entries()).map(([day, count]) => ({ day, count })),
      recentSessions,
      weakCards,
    });
  });

  // Global search across sets and cards
  app.get('/api/search', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const q = ((req.query.q as string) || '').trim();
    if (!q) {
      res.json({ sets: [], cards: [] });
      return;
    }
    const like = `%${escapeLike(q)}%`;

    const matchedSets = db
      .prepare(
        `SELECT s.*, u.display_name as author_name,
          (SELECT COUNT(*) FROM cards c WHERE c.set_id = s.id) as card_count
         FROM study_sets s
         JOIN users u ON s.user_id = u.id
         WHERE (s.user_id = ? OR s.is_public = 1)
           AND (s.title LIKE ? ESCAPE '\\' OR s.description LIKE ? ESCAPE '\\' OR s.tags_json LIKE ? ESCAPE '\\')
         ORDER BY s.updated_at DESC
         LIMIT 10`
      )
      .all(userId, like, like, like) as Array<Record<string, unknown>>;

    const matchedCards = db
      .prepare(
        `SELECT c.*, s.title as set_title
         FROM cards c
         JOIN study_sets s ON c.set_id = s.id
         WHERE (s.user_id = ? OR s.is_public = 1)
           AND (c.term LIKE ? ESCAPE '\\' OR c.definition LIKE ? ESCAPE '\\' OR c.hint LIKE ? ESCAPE '\\')
         ORDER BY c.updated_at DESC
         LIMIT 20`
      )
      .all(userId, like, like, like);

    res.json({
      sets: matchedSets.map(formatSet),
      cards: matchedCards,
    });
  });

  // List study sets with card counts & mastery summary
  app.get('/api/sets', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const query = ((req.query.q as string) || '').trim().toLowerCase();
    const folderId = (req.query.folderId as string) || '';

    let rows = db
      .prepare(
        `SELECT s.*, u.display_name as author_name,
          (SELECT COUNT(*) FROM cards c WHERE c.set_id = s.id) as card_count,
          (SELECT COUNT(*) FROM card_progress p WHERE p.set_id = s.id AND p.user_id = ? AND p.box = 3) as mastered_count,
          (SELECT COUNT(*) FROM card_progress p WHERE p.set_id = s.id AND p.user_id = ? AND p.starred = 1) as starred_count
         FROM study_sets s
         JOIN users u ON s.user_id = u.id
         WHERE s.user_id = ? OR s.is_public = 1
         ORDER BY s.updated_at DESC`
      )
      .all(userId, userId, userId) as Array<Record<string, unknown>>;

    const folderMembershipRows = db
      .prepare(
        `SELECT fs.set_id, fs.folder_id
         FROM folder_sets fs
         JOIN folders f ON fs.folder_id = f.id
         WHERE f.user_id = ?`
      )
      .all(userId) as Array<{ set_id: string; folder_id: string }>;

    const foldersBySet = new Map<string, string[]>();
    for (const r of folderMembershipRows) {
      const list = foldersBySet.get(r.set_id) || [];
      list.push(r.folder_id);
      foldersBySet.set(r.set_id, list);
    }

    if (folderId) {
      rows = rows.filter((r) => (foldersBySet.get(r.id as string) || []).includes(folderId));
    }

    if (query) {
      rows = rows.filter((r) => {
        const title = String(r.title || '').toLowerCase();
        const desc = String(r.description || '').toLowerCase();
        const tags = String(r.tags_json || '').toLowerCase();
        return title.includes(query) || desc.includes(query) || tags.includes(query);
      });
    }

    res.json(
      rows.map((r) => ({
        ...formatSet(r),
        folderIds: foldersBySet.get(r.id as string) || [],
      }))
    );
  });

  // Get single set with cards & user progress
  app.get('/api/sets/:id', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const set = db
      .prepare(
        `SELECT s.*, u.display_name as author_name
         FROM study_sets s JOIN users u ON s.user_id = u.id
         WHERE s.id = ? AND (s.user_id = ? OR s.is_public = 1)`
      )
      .get(paramStr(req.params.id), userId) as Record<string, unknown> | undefined;

    if (!set) {
      res.status(404).json({ error: 'Study set not found' });
      return;
    }

    const cards = db
      .prepare(
        `SELECT c.*,
           COALESCE(p.starred, 0) as starred,
           COALESCE(p.box, 0) as box,
           COALESCE(p.correct_count, 0) as correct_count,
           COALESCE(p.wrong_count, 0) as wrong_count,
           COALESCE(p.streak, 0) as streak,
           COALESCE(p.ease_factor, 2.5) as ease_factor,
           COALESCE(p.interval_days, 0) as interval_days,
           p.next_review_at,
           p.last_reviewed_at
         FROM cards c
         LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
         WHERE c.set_id = ?
         ORDER BY c.position ASC`
      )
      .all(userId, set.id as string);

    const folders = db
      .prepare('SELECT folder_id FROM folder_sets WHERE set_id = ?')
      .all(set.id as string) as Array<{ folder_id: string }>;

    res.json({
      ...formatSet(set),
      folderIds: folders.map((f) => f.folder_id),
      cards,
    });
  });

  // Create study set
  app.post('/api/sets', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const body = req.body as {
      title?: string;
      description?: string;
      termLang?: string;
      defLang?: string;
      tags?: string[];
      diagramImage?: string;
      folderIds?: string[];
      isPublic?: boolean;
      cards?: Array<{
        term: string;
        definition: string;
        hint?: string;
        termImage?: string;
        defImage?: string;
        termAudio?: string;
        defAudio?: string;
        diagramX?: number | null;
        diagramY?: number | null;
      }>;
    };

    const title = (body.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }

    const id = nanoid(10);
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'set'}-${nanoid(5)}`;
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO study_sets (id, user_id, title, description, term_lang, def_lang, tags_json, diagram_image, share_slug, is_public, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        title,
        (body.description || '').trim(),
        body.termLang || 'en-US',
        body.defLang || 'en-US',
        JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
        body.diagramImage || '',
        slug,
        body.isPublic === false ? 0 : 1,
        now,
        now
      );

      const insertCard = db.prepare(
        `INSERT INTO cards (id, set_id, position, term, definition, hint, term_image, def_image, term_audio, def_audio, diagram_x, diagram_y, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      (body.cards || []).forEach((c, idx) => {
        if (!c.term?.trim() && !c.definition?.trim()) return;
        insertCard.run(
          nanoid(10),
          id,
          idx,
          (c.term || '').trim(),
          (c.definition || '').trim(),
          (c.hint || '').trim(),
          c.termImage || '',
          c.defImage || '',
          c.termAudio || '',
          c.defAudio || '',
          c.diagramX ?? null,
          c.diagramY ?? null,
          now,
          now
        );
      });

      if (Array.isArray(body.folderIds)) {
        const insFolder = db.prepare('INSERT OR IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)');
        for (const fid of body.folderIds) {
          insFolder.run(fid, id);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({ id, shareSlug: slug });
  });

  // Update study set & cards
  app.put('/api/sets/:id', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const setId = paramStr(req.params.id);
    const existing = db.prepare('SELECT id, user_id FROM study_sets WHERE id = ?').get(setId) as
      | { id: string; user_id: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Study set not found' });
      return;
    }
    if (existing.user_id !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Not allowed to edit this set' });
      return;
    }

    const body = req.body as {
      title?: string;
      description?: string;
      termLang?: string;
      defLang?: string;
      tags?: string[];
      diagramImage?: string;
      folderIds?: string[];
      isPublic?: boolean;
      cards?: Array<{
        id?: string;
        term: string;
        definition: string;
        hint?: string;
        termImage?: string;
        defImage?: string;
        termAudio?: string;
        defAudio?: string;
        diagramX?: number | null;
        diagramY?: number | null;
      }>;
    };

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE study_sets
         SET title = ?, description = ?, term_lang = ?, def_lang = ?, tags_json = ?, diagram_image = ?, is_public = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        (body.title || 'Untitled Set').trim(),
        (body.description || '').trim(),
        body.termLang || 'en-US',
        body.defLang || 'en-US',
        JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
        body.diagramImage || '',
        body.isPublic === false ? 0 : 1,
        now,
        setId
      );

      if (Array.isArray(body.cards)) {
        const existingCards = db
          .prepare('SELECT id FROM cards WHERE set_id = ?')
          .all(setId) as Array<{ id: string }>;
        const existingIds = new Set(existingCards.map((c) => c.id));
        const incomingIds = new Set(body.cards.map((c) => c.id).filter(Boolean) as string[]);

        // Delete removed cards
        for (const oldId of existingIds) {
          if (!incomingIds.has(oldId)) {
            db.prepare('DELETE FROM cards WHERE id = ?').run(oldId);
          }
        }

        const updateCard = db.prepare(
          `UPDATE cards SET position = ?, term = ?, definition = ?, hint = ?, term_image = ?, def_image = ?, term_audio = ?, def_audio = ?, diagram_x = ?, diagram_y = ?, updated_at = ?
           WHERE id = ? AND set_id = ?`
        );
        const insertCard = db.prepare(
          `INSERT INTO cards (id, set_id, position, term, definition, hint, term_image, def_image, term_audio, def_audio, diagram_x, diagram_y, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        body.cards.forEach((c, idx) => {
          if (!c.term?.trim() && !c.definition?.trim()) return;
          if (c.id && existingIds.has(c.id)) {
            updateCard.run(
              idx,
              (c.term || '').trim(),
              (c.definition || '').trim(),
              (c.hint || '').trim(),
              c.termImage || '',
              c.defImage || '',
              c.termAudio || '',
              c.defAudio || '',
              c.diagramX ?? null,
              c.diagramY ?? null,
              now,
              c.id,
              setId
            );
          } else {
            insertCard.run(
              nanoid(10),
              setId,
              idx,
              (c.term || '').trim(),
              (c.definition || '').trim(),
              (c.hint || '').trim(),
              c.termImage || '',
              c.defImage || '',
              c.termAudio || '',
              c.defAudio || '',
              c.diagramX ?? null,
              c.diagramY ?? null,
              now,
              now
            );
          }
        });
      }

      if (Array.isArray(body.folderIds)) {
        db.prepare('DELETE FROM folder_sets WHERE set_id = ?').run(setId);
        const insFolder = db.prepare('INSERT OR IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)');
        for (const fid of body.folderIds) insFolder.run(fid, setId);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  // Delete set
  app.delete('/api/sets/:id', (req: AuthedRequest, res) => {
    const setId = paramStr(req.params.id);
    const existing = db.prepare('SELECT user_id FROM study_sets WHERE id = ?').get(setId) as
      | { user_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    if (existing.user_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    db.prepare('DELETE FROM study_sets WHERE id = ?').run(setId);
    res.json({ ok: true });
  });

  // Duplicate / Clone a set
  app.post('/api/sets/:id/duplicate', (req: AuthedRequest, res) => {
    const source = getAccessibleSet(paramStr(req.params.id), req.user!.id);
    if (!source) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    const newId = nanoid(10);
    const now = new Date().toISOString();
    const newTitle = `${source.title} (Copy)`;
    const slug = `${newTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'set'}-${nanoid(5)}`;

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO study_sets (id, user_id, title, description, term_lang, def_lang, tags_json, diagram_image, share_slug, is_public, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        newId,
        req.user!.id,
        newTitle,
        source.description,
        source.term_lang,
        source.def_lang,
        source.tags_json,
        source.diagram_image,
        slug,
        now,
        now
      );

      const cards = db.prepare('SELECT * FROM cards WHERE set_id = ? ORDER BY position ASC').all(source.id as string) as Array<
        Record<string, SQLInputValue>
      >;
      const insertCard = db.prepare(
        `INSERT INTO cards (id, set_id, position, term, definition, hint, term_image, def_image, term_audio, def_audio, diagram_x, diagram_y, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      cards.forEach((c, idx) => {
        insertCard.run(
          nanoid(10),
          newId,
          idx,
          c.term,
          c.definition,
          c.hint,
          c.term_image,
          c.def_image,
          c.term_audio,
          c.def_audio,
          c.diagram_x,
          c.diagram_y,
          now,
          now
        );
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({ id: newId });
  });

  // Bulk import preview or append
  app.post('/api/parse-bulk', (req, res) => {
    const { text, termDelimiter, cardDelimiter, fileName } = req.body as {
      text?: string;
      termDelimiter?: string;
      cardDelimiter?: string;
      fileName?: string;
    };
    const result = parseImportContent(
      text || '',
      termDelimiter || 'auto',
      cardDelimiter || '\n',
      fileName || ''
    );
    res.json(result);
  });

  // Export set (JSON, CSV, TSV)
  app.get('/api/sets/:id/export', (req: AuthedRequest, res) => {
    const setId = paramStr(req.params.id);
    const format = ((req.query.format as string) || 'json').toLowerCase();
    const set = getAccessibleSet(setId, req.user!.id);
    if (!set) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const cards = db.prepare('SELECT term, definition, hint FROM cards WHERE set_id = ? ORDER BY position ASC').all(
      setId
    ) as Array<{ term: string; definition: string; hint: string }>;
    const fileSlug = safeDownloadSlug(set.share_slug, setId);

    if (format === 'tsv') {
      const tsv = cards
        .map((c) => {
          const base = `${c.term.replace(/\t/g, ' ')}\t${c.definition.replace(/\t/g, ' ')}`;
          return c.hint ? `${base}\t${c.hint.replace(/\t/g, ' ')}` : base;
        })
        .join('\n');
      res.setHeader('Content-Type', 'text/tab-separated-values; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileSlug}.tsv"`);
      res.send(tsv);
      return;
    }

    if (format === 'csv') {
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
      const csv = ['Term,Definition,Hint', ...cards.map((c) => `${esc(c.term)},${esc(c.definition)},${esc(c.hint || '')}`)].join(
        '\n'
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileSlug}.csv"`);
      res.send(csv);
      return;
    }

    res.json({ title: set.title, description: set.description, cards });
  });

  // Due cards queue across all sets or specific set
  app.get('/api/due', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const setId = req.query.setId as string | undefined;
    const nowIso = new Date().toISOString();

    const rows = db
      .prepare(
        `SELECT c.*, s.title as set_title, s.term_lang, s.def_lang,
           COALESCE(p.starred, 0) as starred,
           COALESCE(p.box, 0) as box,
           COALESCE(p.correct_count, 0) as correct_count,
           COALESCE(p.wrong_count, 0) as wrong_count,
           COALESCE(p.streak, 0) as streak,
           COALESCE(p.ease_factor, 2.5) as ease_factor,
           COALESCE(p.interval_days, 0) as interval_days,
           p.next_review_at
         FROM cards c
         JOIN study_sets s ON c.set_id = s.id
         LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
         WHERE (s.user_id = ? OR s.is_public = 1)
           ${setId ? 'AND c.set_id = ?' : ''}
           AND (p.next_review_at IS NULL OR p.next_review_at <= ?)
         ORDER BY COALESCE(p.next_review_at, '0') ASC, c.position ASC
         LIMIT 60`
      )
      .all(...(setId ? [userId, userId, setId, nowIso] : [userId, userId, nowIso]));

    res.json(rows);
  });

  // Review a card (SM-2 update)
  app.post('/api/progress/review', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const { cardId, setId, quality } = req.body as { cardId: string; setId: string; quality: 0 | 1 | 2 | 3 };
    if (!cardId || !setId || ![0, 1, 2, 3].includes(quality)) {
      res.status(400).json({ error: 'cardId, setId, and quality (0-3) are required' });
      return;
    }

    const cardRow = db
      .prepare(
        `SELECT c.id, c.set_id FROM cards c
         JOIN study_sets s ON c.set_id = s.id
         WHERE c.id = ? AND c.set_id = ? AND (s.user_id = ? OR s.is_public = 1)`
      )
      .get(cardId, setId, userId) as { id: string; set_id: string } | undefined;
    if (!cardRow) {
      res.status(404).json({ error: 'Card not found in accessible study set' });
      return;
    }

    const prev = db
      .prepare('SELECT * FROM card_progress WHERE user_id = ? AND card_id = ?')
      .get(userId, cardId) as
      | {
          box: number;
          ease_factor: number;
          interval_days: number;
          streak: number;
          correct_count: number;
          wrong_count: number;
        }
      | undefined;

    const now = new Date();
    const updated = calculateNextReview(
      {
        box: prev?.box ?? 0,
        easeFactor: prev?.ease_factor ?? 2.5,
        intervalDays: prev?.interval_days ?? 0,
        streak: prev?.streak ?? 0,
        correctCount: prev?.correct_count ?? 0,
        wrongCount: prev?.wrong_count ?? 0,
      },
      quality,
      now
    );

    db.prepare(
      `INSERT INTO card_progress (user_id, card_id, set_id, box, correct_count, wrong_count, streak, ease_factor, interval_days, next_review_at, last_reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, card_id) DO UPDATE SET
         box = excluded.box,
         correct_count = excluded.correct_count,
         wrong_count = excluded.wrong_count,
         streak = excluded.streak,
         ease_factor = excluded.ease_factor,
         interval_days = excluded.interval_days,
         next_review_at = excluded.next_review_at,
         last_reviewed_at = excluded.last_reviewed_at`
    ).run(
      userId,
      cardId,
      setId,
      updated.box,
      updated.correctCount,
      updated.wrongCount,
      updated.streak,
      updated.easeFactor,
      updated.intervalDays,
      updated.nextReviewAt,
      now.toISOString()
    );

    res.json(updated);
  });

  // Toggle star
  app.post('/api/progress/star', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const { cardId, setId, starred } = req.body as { cardId: string; setId: string; starred: boolean };
    if (!cardId || !setId) {
      res.status(400).json({ error: 'cardId and setId are required' });
      return;
    }

    const cardRow = db
      .prepare(
        `SELECT c.id FROM cards c
         JOIN study_sets s ON c.set_id = s.id
         WHERE c.id = ? AND c.set_id = ? AND (s.user_id = ? OR s.is_public = 1)`
      )
      .get(cardId, setId, userId);
    if (!cardRow) {
      res.status(404).json({ error: 'Card not found in accessible study set' });
      return;
    }

    db.prepare(
      `INSERT INTO card_progress (user_id, card_id, set_id, starred)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, card_id) DO UPDATE SET starred = excluded.starred`
    ).run(userId, cardId, setId, starred ? 1 : 0);
    res.json({ starred: !!starred });
  });

  // Reset progress for a set
  app.post('/api/progress/reset/:setId', (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM card_progress WHERE user_id = ? AND set_id = ?').run(
      req.user!.id,
      paramStr(req.params.setId)
    );
    res.json({ ok: true });
  });

  // Grade written answer (Smart Grading + optional AI semantic fallback)
  app.post('/api/grade-answer', async (req: AuthedRequest, res) => {
    const { userAnswer, expected, smartGrading } = req.body as {
      userAnswer?: string;
      expected?: string;
      smartGrading?: boolean;
    };
    const useSmart = smartGrading !== false;
    const result = gradeWrittenAnswer(userAnswer || '', expected || '', useSmart);

    if (!result.correct && useSmart && (userAnswer || '').trim().length >= 4) {
      const userSettings = db
        .prepare('SELECT ai_api_url, ai_api_key, ai_model FROM user_settings WHERE user_id = ?')
        .get(req.user!.id) as { ai_api_url?: string; ai_api_key?: string; ai_model?: string } | undefined;

      const apiUrl = (userSettings?.ai_api_url || config.aiApiUrl || '').trim();
      const apiKey = (userSettings?.ai_api_key || config.aiApiKey || '').trim();
      const model = userSettings?.ai_model || config.aiModel || 'gpt-4o-mini';

      if (apiUrl && apiKey && /^https?:\/\//i.test(apiUrl)) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
          const aiRes = await fetch(apiUrl.replace(/\/+$/, '') + '/chat/completions', {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              temperature: 0,
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'system',
                  content:
                    'You grade flashcard answers. Return strict JSON {"correct": boolean}. Mark true only if the student answer expresses the same core meaning accurately without contradicting negations or key numbers.',
                },
                {
                  role: 'user',
                  content: `Expected: ${expected}\nStudent answer: ${userAnswer}`,
                },
              ],
            }),
          });
          if (aiRes.ok) {
            const data = (await aiRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
            const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}') as { correct?: boolean };
            if (parsed.correct) {
              res.json({
                correct: true,
                exact: false,
                typoForgiven: true,
                semanticMatch: true,
                matchedVariant: expected,
              });
              return;
            }
          }
        } catch {
          // Fall back cleanly to deterministic result
        } finally {
          clearTimeout(timer);
        }
      }
    }

    res.json(result);
  });

  // Study sessions & leaderboards (Match fastest times, Blast high scores, Test results)
  app.post('/api/sessions', (req: AuthedRequest, res) => {
    const { setId, mode, score, total, durationMs, details } = req.body as {
      setId?: string;
      mode?: string;
      score?: number;
      total?: number;
      durationMs?: number;
      details?: Record<string, unknown>;
    };
    if (!setId || !mode) {
      res.status(400).json({ error: 'setId and mode are required' });
      return;
    }
    const setRow = getAccessibleSet(setId, req.user!.id);
    if (!setRow) {
      res.status(404).json({ error: 'Study set not found' });
      return;
    }

    const id = nanoid(10);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO study_sessions (id, user_id, set_id, mode, score, total, duration_ms, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      setId,
      String(mode).slice(0, 32),
      Math.max(0, Math.round(Number(score) || 0)),
      Math.max(0, Math.round(Number(total) || 0)),
      Math.max(0, Math.round(Number(durationMs) || 0)),
      JSON.stringify(details || {}),
      now
    );
    res.status(201).json({ id });
  });

  app.get('/api/sets/:id/leaderboard', (req: AuthedRequest, res) => {
    const setId = paramStr(req.params.id);
    const setRow = getAccessibleSet(setId, req.user!.id);
    if (!setRow) {
      res.status(404).json({ error: 'Study set not found' });
      return;
    }

    const matchTop = db
      .prepare(
        `SELECT ss.duration_ms, ss.created_at, u.display_name
         FROM study_sessions ss JOIN users u ON ss.user_id = u.id
         WHERE ss.set_id = ? AND ss.mode = 'match' AND ss.duration_ms > 0
         ORDER BY ss.duration_ms ASC LIMIT 5`
      )
      .all(setId);

    const blastTop = db
      .prepare(
        `SELECT ss.score, ss.created_at, u.display_name
         FROM study_sessions ss JOIN users u ON ss.user_id = u.id
         WHERE ss.set_id = ? AND ss.mode = 'blast'
         ORDER BY ss.score DESC LIMIT 5`
      )
      .all(setId);

    res.json({ matchTop, blastTop });
  });

  // Folders CRUD
  app.get('/api/folders', (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT f.*, (SELECT COUNT(*) FROM folder_sets fs WHERE fs.folder_id = f.id) as set_count
         FROM folders f
         WHERE f.user_id = ?
         ORDER BY f.updated_at DESC`
      )
      .all(req.user!.id);
    res.json(rows);
  });

  app.post('/api/folders', (req: AuthedRequest, res) => {
    const { name, description, color } = req.body as { name?: string; description?: string; color?: string };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }
    const id = nanoid(10);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO folders (id, user_id, name, description, color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, name.trim(), (description || '').trim(), color || '#E04F33', now, now);
    res.status(201).json({ id });
  });

  app.put('/api/folders/:id', (req: AuthedRequest, res) => {
    const folderId = paramStr(req.params.id);
    const { name, description, color } = req.body as { name?: string; description?: string; color?: string };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }
    const result = db
      .prepare(
        `UPDATE folders SET name = ?, description = ?, color = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(name.trim(), (description || '').trim(), color || '#E04F33', new Date().toISOString(), folderId, req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/folders/:id', (req: AuthedRequest, res) => {
    const result = db.prepare('DELETE FROM folders WHERE id = ? AND user_id = ?').run(paramStr(req.params.id), req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/folders/:id/sets', (req: AuthedRequest, res) => {
    const folderId = paramStr(req.params.id);
    const { setId, action } = req.body as { setId?: string; action?: 'add' | 'remove' };
    if (!setId) {
      res.status(400).json({ error: 'setId is required' });
      return;
    }
    const folder = db.prepare('SELECT id FROM folders WHERE id = ? AND user_id = ?').get(folderId, req.user!.id);
    if (!folder) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    if (action === 'remove') {
      db.prepare('DELETE FROM folder_sets WHERE folder_id = ? AND set_id = ?').run(folderId, setId);
    } else {
      const setRow = getAccessibleSet(setId, req.user!.id);
      if (!setRow) {
        res.status(404).json({ error: 'Study set not found' });
        return;
      }
      db.prepare('INSERT OR IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)').run(folderId, setId);
    }
    db.prepare('UPDATE folders SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), folderId);
    res.json({ ok: true });
  });

  // Study Guides (Magic Notes)
  app.get('/api/guides', (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT g.*, s.title as linked_set_title
         FROM study_guides g
         LEFT JOIN study_sets s ON g.linked_set_id = s.id
         WHERE g.user_id = ?
         ORDER BY g.updated_at DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        ...r,
        keyConcepts: safeJson(r.key_concepts_json as string, []),
      }))
    );
  });

  app.post('/api/guides/generate', async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const { text, title, createSet } = req.body as { text?: string; title?: string; createSet?: boolean };
    if (!text?.trim()) {
      res.status(400).json({ error: 'Notes text is required' });
      return;
    }

    const userSettings = db.prepare('SELECT ai_api_url, ai_api_key, ai_model FROM user_settings WHERE user_id = ?').get(
      userId
    ) as { ai_api_url?: string; ai_api_key?: string; ai_model?: string } | undefined;

    const generated = await generateGuideWithOptionalAI(text, {
      title,
      apiUrl: userSettings?.ai_api_url || config.aiApiUrl,
      apiKey: userSettings?.ai_api_key || config.aiApiKey,
      model: userSettings?.ai_model || config.aiModel,
    });

    const now = new Date().toISOString();
    let linkedSetId: string | null = null;
    const guideId = nanoid(10);

    db.exec('BEGIN');
    try {
      if (createSet && generated.cards.length > 0) {
        linkedSetId = nanoid(10);
        const slug = `${generated.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'set'}-${nanoid(5)}`;
        db.prepare(
          `INSERT INTO study_sets (id, user_id, title, description, tags_json, share_slug, is_public, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          linkedSetId,
          userId,
          generated.title,
          'Generated from Smart Notes',
          JSON.stringify(['Smart Notes']),
          slug,
          now,
          now
        );

        const insCard = db.prepare(
          `INSERT INTO cards (id, set_id, position, term, definition, hint, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        );
        generated.cards.forEach((c, idx) => {
          insCard.run(nanoid(10), linkedSetId, idx, c.term, c.definition, c.hint || '', now, now);
        });
      }

      db.prepare(
        `INSERT INTO study_guides (id, user_id, title, source_text, summary_md, key_concepts_json, linked_set_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        guideId,
        userId,
        generated.title,
        text,
        generated.summaryMd,
        JSON.stringify(generated.keyConcepts),
        linkedSetId,
        now,
        now
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({
      id: guideId,
      linkedSetId,
      ...generated,
    });
  });

  app.delete('/api/guides/:id', (req: AuthedRequest, res) => {
    const result = db.prepare('DELETE FROM study_guides WHERE id = ? AND user_id = ?').run(paramStr(req.params.id), req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Study guide not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Quick-add a single card to an existing set
  app.post('/api/sets/:id/cards', (req: AuthedRequest, res) => {
    const setId = paramStr(req.params.id);
    const existing = db.prepare('SELECT id, user_id FROM study_sets WHERE id = ?').get(setId) as
      | { id: string; user_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Study set not found' });
      return;
    }
    if (existing.user_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Not allowed to edit this set' });
      return;
    }

    const { term, definition, hint } = req.body as { term?: string; definition?: string; hint?: string };
    if (!term?.trim() || !definition?.trim()) {
      res.status(400).json({ error: 'Term and definition are required' });
      return;
    }

    const maxRow = db.prepare('SELECT COALESCE(MAX(position), -1) as maxPos FROM cards WHERE set_id = ?').get(setId) as {
      maxPos: number;
    };
    const cardId = nanoid(10);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO cards (id, set_id, position, term, definition, hint, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(cardId, setId, maxRow.maxPos + 1, term.trim(), definition.trim(), (hint || '').trim(), now, now);
    db.prepare('UPDATE study_sets SET updated_at = ? WHERE id = ?').run(now, setId);

    res.status(201).json({ id: cardId });
  });

  // Full self-hosted backup export & restore
  app.get('/api/backup', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const folders = db.prepare('SELECT * FROM folders WHERE user_id = ?').all(userId);
    const sets = db.prepare('SELECT * FROM study_sets WHERE user_id = ?').all(userId) as Array<Record<string, unknown>>;
    const setIds = sets.map((s) => String(s.id));
    const cards =
      setIds.length > 0
        ? db
            .prepare(`SELECT * FROM cards WHERE set_id IN (${setIds.map(() => '?').join(',')}) ORDER BY position ASC`)
            .all(...setIds)
        : [];
    const folderSets =
      setIds.length > 0
        ? db
            .prepare(`SELECT * FROM folder_sets WHERE set_id IN (${setIds.map(() => '?').join(',')})`)
            .all(...setIds)
        : [];
    const guides = db.prepare('SELECT * FROM study_guides WHERE user_id = ?').all(userId);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="folio-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.json({
      version: 1,
      exportedAt: new Date().toISOString(),
      folders,
      sets,
      cards,
      folderSets,
      guides,
    });
  });

  app.post('/api/restore', (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const payload = req.body as {
      folders?: Array<Record<string, unknown>>;
      sets?: Array<Record<string, unknown>>;
      cards?: Array<Record<string, unknown>>;
      folderSets?: Array<{ folder_id: string; set_id: string }>;
      guides?: Array<Record<string, unknown>>;
    };

    if (!payload || !Array.isArray(payload.sets)) {
      res.status(400).json({ error: 'Invalid backup JSON file' });
      return;
    }

    const now = new Date().toISOString();
    const folderIdMap = new Map<string, string>();
    const setIdMap = new Map<string, string>();

    db.exec('BEGIN');
    try {
      for (const f of Array.isArray(payload.folders) ? payload.folders : []) {
        if (!f || typeof f !== 'object') continue;
        const newFid = nanoid(10);
        folderIdMap.set(String(f.id), newFid);
        db.prepare(
          `INSERT INTO folders (id, user_id, name, description, color, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newFid,
          userId,
          String(f.name || 'Restored Folder'),
          String(f.description || ''),
          String(f.color || '#E04F33'),
          now,
          now
        );
      }

      for (const s of payload.sets) {
        if (!s || typeof s !== 'object') continue;
        const newSid = nanoid(10);
        setIdMap.set(String(s.id), newSid);
        const title = String(s.title || 'Restored Set');
        const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'set'}-${nanoid(5)}`;
        const safeTags = Array.isArray(safeJson(typeof s.tags_json === 'string' ? s.tags_json : undefined, []))
          ? safeJson(typeof s.tags_json === 'string' ? s.tags_json : undefined, [])
          : [];
        db.prepare(
          `INSERT INTO study_sets (id, user_id, title, description, term_lang, def_lang, tags_json, diagram_image, share_slug, is_public, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newSid,
          userId,
          title,
          String(s.description || ''),
          String(s.term_lang || 'en-US'),
          String(s.def_lang || 'en-US'),
          JSON.stringify(safeTags),
          String(s.diagram_image || ''),
          slug,
          s.is_public === 0 ? 0 : 1,
          now,
          now
        );
      }

      const insCard = db.prepare(
        `INSERT INTO cards (id, set_id, position, term, definition, hint, term_image, def_image, term_audio, def_audio, diagram_x, diagram_y, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      (Array.isArray(payload.cards) ? payload.cards : []).forEach((c, idx) => {
        if (!c || typeof c !== 'object') return;
        const mappedSid = setIdMap.get(String(c.set_id));
        if (!mappedSid) return;
        insCard.run(
          nanoid(10),
          mappedSid,
          Number.isFinite(Number(c.position)) ? Number(c.position) : idx,
          String(c.term || ''),
          String(c.definition || ''),
          String(c.hint || ''),
          String(c.term_image || ''),
          String(c.def_image || ''),
          String(c.term_audio || ''),
          String(c.def_audio || ''),
          c.diagram_x != null && Number.isFinite(Number(c.diagram_x)) ? Number(c.diagram_x) : null,
          c.diagram_y != null && Number.isFinite(Number(c.diagram_y)) ? Number(c.diagram_y) : null,
          now,
          now
        );
      });

      const insFs = db.prepare('INSERT OR IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)');
      for (const fsRow of Array.isArray(payload.folderSets) ? payload.folderSets : []) {
        if (!fsRow || typeof fsRow !== 'object') continue;
        const fid = folderIdMap.get(fsRow.folder_id);
        const sid = setIdMap.get(fsRow.set_id);
        if (fid && sid) insFs.run(fid, sid);
      }

      const insGuide = db.prepare(
        `INSERT INTO study_guides (id, user_id, title, source_text, summary_md, key_concepts_json, linked_set_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const g of Array.isArray(payload.guides) ? payload.guides : []) {
        if (!g || typeof g !== 'object') continue;
        const linkedSid = g.linked_set_id ? (setIdMap.get(String(g.linked_set_id)) ?? null) : null;
        const safeConcepts = Array.isArray(
          safeJson(typeof g.key_concepts_json === 'string' ? g.key_concepts_json : undefined, [])
        )
          ? safeJson(typeof g.key_concepts_json === 'string' ? g.key_concepts_json : undefined, [])
          : [];
        insGuide.run(
          nanoid(10),
          userId,
          String(g.title || 'Restored Guide'),
          String(g.source_text || ''),
          String(g.summary_md || ''),
          JSON.stringify(safeConcepts),
          linkedSid,
          now,
          now
        );
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.status(201).json({ restoredSets: setIdMap.size, restoredFolders: folderIdMap.size });
  });

  // Consistent JSON error handler (Multer limits/type errors, malformed JSON, unexpected errors)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file is too large (max 15 MB)' : err.message;
      res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: msg });
      return;
    }
    if (err instanceof SyntaxError && 'status' in err) {
      res.status(400).json({ error: 'Invalid JSON request body' });
      return;
    }
    if (err instanceof Error && err.message === 'Unsupported media file type') {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

function formatSet(row: Record<string, unknown>) {
  return {
    id: row.id,
    userId: row.user_id,
    authorName: row.author_name || 'Scholar',
    title: row.title,
    description: row.description || '',
    termLang: row.term_lang || 'en-US',
    defLang: row.def_lang || 'en-US',
    tags: safeJson<string[]>(row.tags_json as string, []),
    diagramImage: row.diagram_image || '',
    shareSlug: row.share_slug || '',
    isPublic: Boolean(row.is_public),
    cardCount: row.card_count ?? undefined,
    masteredCount: row.mastered_count ?? undefined,
    starredCount: row.starred_count ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function safeJson<T>(str: string | undefined, fallback: T): T {
  if (!str) return fallback;
  try {
    return JSON.parse(str) as T;
  } catch {
    return fallback;
  }
}
