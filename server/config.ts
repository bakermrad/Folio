import path from 'node:path';
import fs from 'node:fs';

export const config = {
  port: Number(process.env.PORT || 3000),
  dataDir: path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data')),
  authRequired: process.env.AUTH_REQUIRED === 'true',
  sessionSecret: process.env.SESSION_SECRET || 'folio-dev-secret-change-in-prod',
  aiApiUrl: process.env.AI_API_URL || '',
  aiApiKey: process.env.AI_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'gpt-4o-mini',
};

export const uploadsDir = path.join(config.dataDir, 'uploads');
export const dbPath = path.join(config.dataDir, 'folio.db');

export function ensureDataDirs(): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });
}
