# LexiSprint

A B1+ to B2 English vocabulary & usage micro-learning PWA built for **3–5 minute daily sprints** across **Desktop Web, iPhone (PWA), and iPad (PWA)**.

## Core Highlights

- **100% Tap-Only UX:** Zero typing required — designed for one-handed thumb use on mobile, split/rail layouts on iPad, and wide Bento layouts with optional keyboard shortcuts on Desktop (iOS 26 Pure Capsule Glass aesthetic).
- **6-Stage Leitner SRS (Box 0 → 5):** Spaced repetition (`0 → 1 → 3 → 7 → 14 → 30` days) with automatic **Retention Check** for mastered words (Box ≥ 3).
- **4-Round Active Recall & Interleaving:**
  1. New word intro + EN→VI recognition MCQ
  2. Tap fill-in-the-blank & fast pair matching
  3. Real-world workplace (Slack, code review, sprint demo) & daily scenario MCQ
  4. Duolingo-style Word Tiles sentence assembly
- **Lightweight Gamification:** Accuracy + speed scoring, Daily Streak with 7-week heatmap, interactive 6-stage Mastery Chart, end-of-session Mistake Review queue, and browser Web Speech API pronunciation (1.0x & 0.8x slow mode).
- **Multi-User Google Login & Per-Account Google Sheet:** Sign in with Google, paste your own read-only Google Sheet link in **Settings**, and sync 1-way into isolated per-account SQLite storage (includes downloadable `.csv` template & Gemini prompt).

## Tech Stack

- **Backend:** Go standard library (`net/http`, `embed.FS`) + pure-Go SQLite (`modernc.org/sqlite`, WAL mode) compiled into a single self-contained binary.
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Motion, Lucide Icons, and i18next.
- **Hosting:** Fly.io with Persistent Volume storage and manual tag-based GitHub Actions CD.

## Quickstart

```bash
# 1. Copy environment template and configure values
cp .env.example .env

# 2. Build frontend assets
npm --prefix web ci && npm --prefix web run build

# 3. Run the server locally
go run ./cmd/lexisprint
```

Default local URL: `http://localhost:8080` (health check: `GET /api/health`).
