import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { getDb } from './db.js';
import { createApp } from './app.js';

const db = getDb();
const app = createApp(db);

// In production, serve built Vite SPA
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(config.port, '0.0.0.0', () => {
  console.log(`Folio Study server listening on http://0.0.0.0:${config.port}`);
});
