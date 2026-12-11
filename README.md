# LexiSprint

Personal B1+ to B2 English micro-learning PWA built for **3–5 minute morning sprints** across **Desktop Web, iPhone 12 Pro Max (PWA), and iPad (PWA)**.

> **Project Status:** Project foundation, specifications, and **UI Design System (Style 01: iOS 26 Pure Capsule Glass)** are approved — see [specs/04-ui-design-brief.md](specs/04-ui-design-brief.md). Ready for implementation.

## Core Highlights

- **100% Tap-Only UX:** Zero typing required. Optimized for one-handed thumb use on iPhone 12 Pro Max, landscape/wide screens on iPad, and mouse/keyboard shortcuts on Desktop.
- **Leitner SRS (Box 0 → 5):** Spaced repetition (`0 → 1 → 3 → 7 → 14 → 30` days) with automatic **Retention Check** for mastered words (Box ≥ 3).
- **4-Round Active Recall & Interleaving:**
  1. New word intro + EN→VI recognition MCQ
  2. Tap fill-in-the-blank & fast pair matching
  3. Real-world workplace (Slack, code review, sprint demo) & daily scenario MCQ
  4. Duolingo-style Word Tiles sentence assembly
- **Lightweight Gamification:** Score (accuracy + speed), Daily Streak, end-of-session Mistake Review queue, and Web Speech API pronunciation.
- **Single-Binary Architecture:** Go backend with embedded PWA frontend (`embed.FS`), SQLite (WAL mode), and 1-way sync from a Google Sheet populated by Gemini's scheduled runs.

## Repository Structure

```text
LexiSprint/
├── AGENTS.md                   # AI coding agent guidelines & project rules
├── README.md                   # Project overview & quickstart
├── Makefile                    # Common dev/build/test commands
├── Dockerfile                  # Multi-stage container build (Fly.io / VPS)
├── fly.toml                    # Fly.io deployment config with persistent volume
├── go.mod                      # Go module definition
├── cmd/
│   └── lexisprint/             # Application entrypoint
├── internal/
│   ├── config/                 # Environment configuration loader
│   ├── db/                     # SQLite WAL setup & SQL migrations
│   ├── httpapi/                # REST API router & handlers
│   ├── srs/                    # Leitner SRS & 4-round session engine
│   └── sync/                   # 1-way Google Sheets ingestion worker
├── web/                        # PWA frontend workspace (UI design pending)
│   ├── embed.go                # Go embed.FS bridge for single-binary builds
│   └── dist/                   # Built static assets & PWA manifest
├── specs/                      # Product, algorithm, data, API & UI specs
│   ├── 00-product-spec.md
│   ├── 01-learning-engine.md
│   ├── 02-data-model.md
│   ├── 03-api-contract.md
│   └── 04-ui-design-brief.md
└── docs/                       # Architecture, deployment & Sheets setup
    ├── architecture.md
    ├── deployment.md
    └── google-sheets-setup.md
```

## Quickstart (Skeleton)

```bash
# Copy environment template
cp .env.example .env

# Run the Go server locally (serves health check + placeholder page)
go run ./cmd/lexisprint
```

Default URL: `http://localhost:8080` (health check: `GET /api/health`).
