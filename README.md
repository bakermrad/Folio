# Folio — Self-Hosted Tactile Study Studio

A self-hostable, Quizlet Plus Unlimited-inspired study studio designed with a calm **Warm Paper & Ink** editorial aesthetic and built on Node.js, React, and embedded SQLite (`node:sqlite`) for effortless single-container Docker hosting.

## Features

- **Unlimited Study Sets, Folders & Cards**: Zero artificial caps or paywalls.
- **7 Complete Study Modes**:
  - **Flashcards**: 3D flip cards, keyboard shortcuts (`Space`, `Arrows`, `1`/`2`, `S`, `H`), autoplay, front/back swap, Track Progress (SM-2) vs Free Play, and multi-language TTS pronunciation.
  - **Learn (Adaptive Mastery)**: Progressive Multiple Choice, True/False, and Written recall with SM-2 spaced repetition scheduling and "Override: I was right".
  - **Test**: Customizable practice exams (Written, Multiple Choice, True/False), instant grading, score breakdown, answer overrides, and print layout.
  - **Match**: Timed tile-matching game with mismatch penalties and personal-best leaderboard.
  - **Blast**: Fast-paced recall arcade with streaks, multipliers, and high scores.
  - **Write**: Focused spelling & audio dictation practice.
  - **Interactive Diagram / Image Occlusion**: Upload diagrams, drop numbered pins, and test spatial recall.
- **Spaced Repetition Due Queue**: Global SM-2 review queue across all sets + 70-day study heatmap and daily goals.
- **Rich Text, LaTeX & Media**: Supports `**bold**`, `*italic*`, `==highlight==`, `` `code` ``, `$LaTeX$` math (via KaTeX), plus local image uploads.
- **Smart Notes & Bulk Import**: Paste Quizlet/CSV/TSV decks or raw lecture notes (`Term: Definition`, `Q:/A:`, `{{cloze}}`) to auto-generate study guides and flashcard sets offline—or optionally plug in any OpenAI-compatible endpoint (OpenAI, Ollama, OpenRouter).

## Quick Start with Docker

```bash
docker compose up -d --build
```

Then open **http://localhost:3000**.

All SQLite data (`folio.db`) and uploaded diagram/card images are persisted in the `folio_data` Docker volume (`/app/data`).

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `DATA_DIR` | `/app/data` | Persistent storage for SQLite DB & uploads |
| `AUTH_REQUIRED` | `false` | Set to `true` to require login for multi-user hosting |
| `SESSION_SECRET` | — | Random secret string for production |
| `AI_API_URL` | `""` | Optional OpenAI-compatible base URL (e.g. Ollama/OpenAI) |
| `AI_API_KEY` | `""` | Optional API key |
| `AI_MODEL` | `gpt-4o-mini` | Optional model name |

## Local Development

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://localhost:3000`

### Production Build & Tests

```bash
npm run typecheck
npm test
npm run build
npm start
```
