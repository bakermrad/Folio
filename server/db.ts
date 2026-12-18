import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { dbPath, ensureDataDirs, uploadsDir } from './config.js';

let _db: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (_db && !customPath) return _db;
  if (!customPath) ensureDataDirs();

  const db = new DatabaseSync(customPath || dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  initSchema(db);
  seedDefaults(db, customPath ? undefined : uploadsDir);

  if (!customPath) _db = db;
  return db;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'light',
      daily_goal INTEGER NOT NULL DEFAULT 20,
      smart_grading INTEGER NOT NULL DEFAULT 1,
      sound_effects INTEGER NOT NULL DEFAULT 1,
      tts_rate REAL NOT NULL DEFAULT 1.0,
      ai_api_url TEXT NOT NULL DEFAULT '',
      ai_api_key TEXT NOT NULL DEFAULT '',
      ai_model TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#E04F33',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_sets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      term_lang TEXT NOT NULL DEFAULT 'en-US',
      def_lang TEXT NOT NULL DEFAULT 'en-US',
      tags_json TEXT NOT NULL DEFAULT '[]',
      diagram_image TEXT NOT NULL DEFAULT '',
      share_slug TEXT UNIQUE,
      is_public INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folder_sets (
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      set_id TEXT NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
      PRIMARY KEY (folder_id, set_id)
    );

    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      set_id TEXT NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      term TEXT NOT NULL,
      definition TEXT NOT NULL,
      hint TEXT NOT NULL DEFAULT '',
      term_image TEXT NOT NULL DEFAULT '',
      def_image TEXT NOT NULL DEFAULT '',
      term_audio TEXT NOT NULL DEFAULT '',
      def_audio TEXT NOT NULL DEFAULT '',
      diagram_x REAL,
      diagram_y REAL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_progress (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      set_id TEXT NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
      starred INTEGER NOT NULL DEFAULT 0,
      box INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      interval_days REAL NOT NULL DEFAULT 0,
      next_review_at TEXT,
      last_reviewed_at TEXT,
      PRIMARY KEY (user_id, card_id)
    );

    CREATE TABLE IF NOT EXISTS study_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      set_id TEXT NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_guides (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      source_text TEXT NOT NULL,
      summary_md TEXT NOT NULL,
      key_concepts_json TEXT NOT NULL DEFAULT '[]',
      linked_set_id TEXT REFERENCES study_sets(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_cards_set_pos ON cards(set_id, position);
    CREATE INDEX IF NOT EXISTS idx_progress_user_due ON card_progress(user_id, next_review_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_created ON study_sessions(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON sessions(expires_at);
  `);

  // Safe migration for existing databases missing sound_effects column
  const cols = db.prepare(`PRAGMA table_info(user_settings)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'sound_effects')) {
    db.exec(`ALTER TABLE user_settings ADD COLUMN sound_effects INTEGER NOT NULL DEFAULT 1;`);
  }
}

function createSampleCellDiagramSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" width="800" height="520">
  <defs>
    <radialGradient id="cyto" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="#FFFDF7"/>
      <stop offset="100%" stop-color="#EFE8D8"/>
    </radialGradient>
    <radialGradient id="nuc" cx="40%" cy="40%" r="60%">
      <stop offset="0%" stop-color="#D97757"/>
      <stop offset="100%" stop-color="#A84A32"/>
    </radialGradient>
  </defs>
  <rect width="800" height="520" fill="#F6F3EC"/>
  <!-- Outer Membrane -->
  <ellipse cx="400" cy="260" rx="340" ry="215" fill="url(#cyto)" stroke="#2C302E" stroke-width="8"/>
  <ellipse cx="400" cy="260" rx="330" ry="205" fill="none" stroke="#8C7A6B" stroke-width="2" stroke-dasharray="6,4"/>
  <!-- Nucleus & Nucleolus -->
  <circle cx="380" cy="245" r="78" fill="url(#nuc)" stroke="#5A2316" stroke-width="4"/>
  <circle cx="395" cy="235" r="26" fill="#4A1D13" opacity="0.85"/>
  <!-- Endoplasmic Reticulum -->
  <path d="M285 210 Q245 245 280 295 Q255 320 300 335" fill="none" stroke="#3B6E8C" stroke-width="10" stroke-linecap="round"/>
  <path d="M265 195 Q215 245 255 315" fill="none" stroke="#3B6E8C" stroke-width="8" stroke-linecap="round"/>
  <!-- Mitochondria -->
  <g transform="translate(555,175) rotate(-25)">
    <ellipse cx="0" cy="0" rx="55" ry="26" fill="#D97706" stroke="#78350F" stroke-width="3"/>
    <path d="M-40 0 Q-25 -15 -10 0 T20 0 T40 0" fill="none" stroke="#FEF3C7" stroke-width="3"/>
  </g>
  <g transform="translate(220,370) rotate(18)">
    <ellipse cx="0" cy="0" rx="48" ry="22" fill="#D97706" stroke="#78350F" stroke-width="3"/>
    <path d="M-34 0 Q-20 -12 -8 0 T16 0 T34 0" fill="none" stroke="#FEF3C7" stroke-width="3"/>
  </g>
  <!-- Golgi Apparatus -->
  <g transform="translate(530,335) rotate(15)">
    <path d="M-45 -18 Q0 -30 45 -18" fill="none" stroke="#1F8A5B" stroke-width="8" stroke-linecap="round"/>
    <path d="M-55 -2 Q0 -16 55 -2" fill="none" stroke="#1F8A5B" stroke-width="8" stroke-linecap="round"/>
    <path d="M-40 14 Q0 2 40 14" fill="none" stroke="#1F8A5B" stroke-width="8" stroke-linecap="round"/>
  </g>
  <!-- Lysosome & Vacuole -->
  <circle cx="170" cy="185" r="24" fill="#7C3AED" opacity="0.85" stroke="#4C1D95" stroke-width="3"/>
  <ellipse cx="620" cy="270" rx="36" ry="28" fill="#0EA5E9" opacity="0.35" stroke="#0369A1" stroke-width="3"/>
  <!-- Ribosomes (dots) -->
  <circle cx="315" cy="160" r="4.5" fill="#18181B"/>
  <circle cx="332" cy="152" r="4.5" fill="#18181B"/>
  <circle cx="480" cy="220" r="4.5" fill="#18181B"/>
  <circle cx="465" cy="340" r="4.5" fill="#18181B"/>
  <!-- Centrosome -->
  <g transform="translate(475,145)">
    <circle cx="0" cy="0" r="24" fill="#FEF3C7" stroke="#D97706" stroke-width="2" stroke-dasharray="3,3"/>
    <rect x="-15" y="-5" width="30" height="10" rx="3" fill="#B91C1C"/>
    <rect x="-5" y="-15" width="10" height="30" rx="3" fill="#B91C1C"/>
  </g>
</svg>`;
}

export function seedDefaults(db: DatabaseSync, uploadTargetDir?: string): void {
  const existingUser = db.prepare('SELECT id FROM users WHERE id = ?').get('local');
  const now = new Date().toISOString();

  if (!existingUser) {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run('local', 'scholar', 'Studio Scholar', '', 'admin', now);

    db.prepare(
      `INSERT INTO user_settings (user_id, theme, daily_goal, smart_grading, tts_rate)
       VALUES (?, 'light', 20, 1, 1.0)`
    ).run('local');
  }

  const setCount = db.prepare('SELECT COUNT(*) as c FROM study_sets').get() as { c: number };
  if (setCount.c > 0) return;

  let diagramUrl = '';
  if (uploadTargetDir) {
    const diagramFilename = 'sample-cell-diagram.svg';
    fs.writeFileSync(path.join(uploadTargetDir, diagramFilename), createSampleCellDiagramSvg(), 'utf8');
    diagramUrl = `/uploads/${diagramFilename}`;
  }

  const folderSciId = nanoid(10);
  const folderLangId = nanoid(10);

  db.prepare(
    `INSERT INTO folders (id, user_id, name, description, color, created_at, updated_at)
     VALUES (?, 'local', ?, ?, ?, ?, ?)`
  ).run(folderSciId, 'Sciences & Engineering', 'Core STEM decks, diagrams, and architecture notes', '#1F8A5B', now, now);

  db.prepare(
    `INSERT INTO folders (id, user_id, name, description, color, created_at, updated_at)
     VALUES (?, 'local', ?, ?, ?, ?, ?)`
  ).run(folderLangId, 'Languages', 'Vocabulary and conversational fluency with audio pronunciation', '#E04F33', now, now);

  const insertSet = db.prepare(
    `INSERT INTO study_sets (id, user_id, title, description, term_lang, def_lang, tags_json, diagram_image, share_slug, is_public, created_at, updated_at)
     VALUES (?, 'local', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  const insertCard = db.prepare(
    `INSERT INTO cards (id, set_id, position, term, definition, hint, diagram_x, diagram_y, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // 1. Cell Biology Diagram Set
  const bioSetId = nanoid(10);
  insertSet.run(
    bioSetId,
    'Eukaryotic Cell Anatomy (Interactive Diagram)',
    'Identify key organelles on the cell cross-section diagram and master their biological functions.',
    'en-US',
    'en-US',
    JSON.stringify(['Biology', 'Diagram', 'Anatomy']),
    diagramUrl,
    'cell-anatomy',
    now,
    now
  );
  db.prepare('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)').run(folderSciId, bioSetId);

  const bioCards: Array<[string, string, string, number, number]> = [
    ['Nucleus', 'Membrane-bound organelle containing chromosomal DNA and coordinating gene expression.', 'Central command sphere', 41.5, 52.0],
    ['Nucleolus', 'Dense sub-region inside the nucleus where ribosomal RNA (rRNA) is transcribed and assembled.', 'Dark core inside nucleus', 49.4, 45.2],
    ['Mitochondrion', 'Double-membraned organelle that generates ATP through oxidative phosphorylation.', 'Powerhouse with cristae folds', 69.4, 33.6],
    ['Rough Endoplasmic Reticulum', 'Network of membranes studded with ribosomes that synthesizes and folds secretory proteins.', 'Blue folded ribbons left of nucleus', 34.4, 47.1],
    ['Golgi Apparatus', 'Stacked cisternae that modify, sort, and package proteins into vesicles for secretion.', 'Green stacked arcs', 66.2, 64.4],
    ['Lysosome', 'Acidic vesicle filled with hydrolytic enzymes that digest worn-out organelles and macromolecules.', 'Purple spherical vesicle', 21.2, 35.6],
    ['Plasma Membrane', 'Selectively permeable phospholipid bilayer enclosing the cytoplasm.', 'Outer boundary ring', 92.5, 50.0],
    ['Ribosomes', 'Molecular machines made of rRNA and protein that translate mRNA into polypeptide chains.', 'Small black dots in cytoplasm', 41.5, 29.2],
    ['Vacuole', 'Membrane-enclosed fluid sac storing water, ions, and nutrients.', 'Blue oval sac on right', 77.5, 51.9],
    ['Centrosome', 'Microtubule-organizing center containing paired centrioles that guide mitotic spindle assembly.', 'Red cross-shaped pair at top right', 59.4, 27.9],
  ];
  bioCards.forEach(([term, def, hint, x, y], idx) => {
    insertCard.run(nanoid(10), bioSetId, idx, term, def, hint, x, y, now, now);
  });

  // 2. Spanish Essentials
  const spanSetId = nanoid(10);
  insertSet.run(
    spanSetId,
    'Spanish Essentials & Conversational Phrases',
    'High-frequency Spanish phrases with audio TTS pronunciation and cultural hints.',
    'es-ES',
    'en-US',
    JSON.stringify(['Spanish', 'Language', 'Travel']),
    '',
    'spanish-essentials',
    now,
    now
  );
  db.prepare('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)').run(folderLangId, spanSetId);

  const spanCards: Array<[string, string, string]> = [
    ['Buenos días', 'Good morning', 'Used before noon'],
    ['¿Cuánto cuesta esto?', 'How much does this cost?', 'Shopping essential'],
    ['La cuenta, por favor', 'The bill, please', 'At a restaurant'],
    ['No entiendo', 'I do not understand', 'Polite clarification'],
    ['¿Dónde está la estación?', 'Where is the station?', 'Asking for directions'],
    ['Con mucho gusto', 'With pleasure / Gladly', 'Warm response to thanks'],
    ['Aprender de memoria', 'To learn by heart', 'Idiom for memorizing'],
    ['La biblioteca', 'The library', 'Quiet place to study'],
    ['Madrugar', 'To wake up early', 'Verb with no single-word English equivalent'],
    ['Sobremesa', 'Time spent chatting at the table after a meal', 'Cultural concept'],
  ];
  spanCards.forEach(([term, def, hint], idx) => {
    insertCard.run(nanoid(10), spanSetId, idx, term, def, hint, null, null, now, now);
  });

  // 3. System Design & Distributed Systems
  const sysSetId = nanoid(10);
  insertSet.run(
    sysSetId,
    'Distributed Systems & Architecture',
    'Essential theorems, consistency models, and scaling primitives for system design.',
    'en-US',
    'en-US',
    JSON.stringify(['Computer Science', 'Architecture']),
    '',
    'distributed-systems',
    now,
    now
  );
  db.prepare('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)').run(folderSciId, sysSetId);

  const sysCards: Array<[string, string, string]> = [
    ['CAP Theorem', 'A distributed data store can guarantee at most two of **Consistency**, **Availability**, and **Partition Tolerance**.', 'Brewer (2000)'],
    ['Consistent Hashing', 'A ring-based partitioning scheme that minimizes key remapping to `O(K/N)` when nodes join or leave.', 'Used in Dynamo, Cassandra'],
    ['Idempotency Key', 'A client-supplied unique token ensuring retried requests produce the **exact same side effect** once.', 'Crucial for payment APIs'],
    ['Write-Ahead Log (WAL)', 'An append-only disk log recording mutations before applying them to B-trees or memtables for crash recovery.', 'SQLite & Postgres use this'],
    ['Circuit Breaker', 'A resilience pattern that trips open after repeated downstream failures to prevent cascading timeouts.', 'Closed -> Open -> Half-Open'],
    ['Backpressure', 'A flow-control mechanism where slow consumers signal upstream producers to slow down or buffer.', 'Prevents OOM crashes'],
    ['Raft Consensus', 'A leader-elected consensus algorithm splitting agreement into leader election, log replication, and safety.', 'Alternative to Paxos'],
    ['Bloom Filter', 'A space-efficient probabilistic set structure with **zero false negatives** and tunable false positives.', 'Checks SSTables before disk read'],
  ];
  sysCards.forEach(([term, def, hint], idx) => {
    insertCard.run(nanoid(10), sysSetId, idx, term, def, hint, null, null, now, now);
  });

  // 4. Calculus & Physics Formulas (with KaTeX math)
  const mathSetId = nanoid(10);
  insertSet.run(
    mathSetId,
    'Calculus & Physics Core Identities',
    'Key derivatives, integrals, and physical laws rendered with crisp LaTeX math.',
    'en-US',
    'en-US',
    JSON.stringify(['Math', 'Physics', 'LaTeX']),
    '',
    'calc-physics',
    now,
    now
  );
  db.prepare('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)').run(folderSciId, mathSetId);

  const mathCards: Array<[string, string, string]> = [
    ['Euler’s Identity', '$e^{i\\pi} + 1 = 0$', 'Connects five fundamental constants'],
    ['Fundamental Theorem of Calculus', '$\\int_a^b f(x)\\,dx = F(b) - F(a)$', 'Relates antiderivative to definite integral'],
    ['Bayes’ Theorem', '$P(A|B) = \\frac{P(B|A)\\,P(A)}{P(B)}$', 'Conditional probability update'],
    ['Mass-Energy Equivalence', '$E = \\sqrt{(pc)^2 + (m_0 c^2)^2}$', 'Full relativistic form'],
    ['Schrödinger Equation (Time-Independent)', '$\\hat{H}\\psi = E\\psi$', 'Quantum eigenvalue problem'],
    ['Gaussian Integral', '$\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}$', 'Classic polar-coordinate integral'],
  ];
  mathCards.forEach(([term, def, hint], idx) => {
    insertCard.run(nanoid(10), mathSetId, idx, term, def, hint, null, null, now, now);
  });

  // Seed initial study guide
  db.prepare(
    `INSERT INTO study_guides (id, user_id, title, source_text, summary_md, key_concepts_json, linked_set_id, created_at, updated_at)
     VALUES (?, 'local', ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    nanoid(10),
    'Distributed Systems Cheat Sheet',
    'CAP Theorem: A distributed data store can guarantee at most two of Consistency, Availability, and Partition Tolerance.\nConsistent Hashing: Ring-based partitioning minimizing key movement on cluster resize.\nWrite-Ahead Log (WAL): Append-only durability log written prior to data page updates.',
    '### Key Takeaways\n\n- **CAP Theorem**: Trade-off between Consistency and Availability during network partitions.\n- **Consistent Hashing**: Keeps cluster rebalancing `O(K/N)`.\n- **Write-Ahead Log (WAL)**: Enables atomic crash recovery.',
    JSON.stringify([
      { concept: 'CAP Theorem', explanation: 'At most 2 of Consistency, Availability, Partition Tolerance.' },
      { concept: 'Consistent Hashing', explanation: 'Minimizes key movement when nodes join or leave.' },
      { concept: 'Write-Ahead Log (WAL)', explanation: 'Append-only log ensuring durability before page writes.' },
    ]),
    sysSetId,
    now,
    now
  );

  // Seed a couple of recent study sessions so dashboard has rich initial feedback
  const yesterday = new Date(Date.now() - 86400000).toISOString();
  db.prepare(
    `INSERT INTO study_sessions (id, user_id, set_id, mode, score, total, duration_ms, details_json, created_at)
     VALUES (?, 'local', ?, 'match', 8, 8, 18420, '{"bestTime":true}', ?)`
  ).run(nanoid(10), spanSetId, yesterday);
  db.prepare(
    `INSERT INTO study_sessions (id, user_id, set_id, mode, score, total, duration_ms, details_json, created_at)
     VALUES (?, 'local', ?, 'learn', 9, 10, 95000, '{}', ?)`
  ).run(nanoid(10), bioSetId, now);
}
