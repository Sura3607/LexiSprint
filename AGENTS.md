# AGENTS.md — LexiSprint Engineering Guide

This file provides persistent instructions and architectural guardrails for AI coding agents working in the **LexiSprint** repository.

## 1. Product Context

**LexiSprint** is a personal, single-user (initially) English vocabulary & usage trainer targeting **B1+ to B2** (workplace/developer communication + everyday English) in **3–5 minute daily sprints**.

- **Target Devices:** Desktop Web, iPhone 12 Pro Max (iOS Safari PWA), iPad (iPadOS Safari PWA).
- **Interaction Rule:** **100% tap-only** (no typing required). Support keyboard shortcuts as an enhancement on Desktop, never as a requirement.
- **Design Status:** **Approved — Style 01: iOS 26 Pure Capsule Glass** (fresh morning sky-blue Liquid Glass, floating translucent capsules, Apple spring animations). Follow `specs/04-ui-design-brief.md` strictly for colors, glass tokens, typography, and responsive iPhone/iPad/Desktop chrome.

## 2. Source of Truth (Read Before Coding)

Always check the relevant spec before implementing or modifying a subsystem:

- Product requirements & scope: `specs/00-product-spec.md`
- Leitner SRS, 4-round session flow, scoring, streak: `specs/01-learning-engine.md`
- SQLite schema & Google Sheets ingestion contract: `specs/02-data-model.md`
- REST API endpoints & JSON payloads: `specs/03-api-contract.md`
- UI design brief & PWA constraints: `specs/04-ui-design-brief.md`
- System architecture: `docs/architecture.md`
- Development & TDD workflow: `docs/develop.md`
- Git branching, squash-only PRs & version tagging: `docs/git-workflow.md`
- Tag-based CD, environments, stop & daily monitor workflows: `docs/deploy-workflow.md`
- Deployment targets (Fly.io, VPS+Caddy, Railway/Render): `docs/deployment.md`

If code and specs diverge, update the spec in the same change (or ask the user if it's a product decision).

## 3. Tech Stack & Architectural Constraints

- **Backend:** Go (`cmd/lexisprint`, `internal/*`).
  - Prefer **standard library** (`net/http` with Go 1.22+ routing patterns, `encoding/json`, `log/slog`, `embed`) over heavy frameworks.
  - Build into a **single self-contained binary** that embeds compiled frontend assets from `web/dist` via `web/embed.go`.
- **Database:** SQLite in **WAL mode** (`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;`).
  - Prefer pure-Go SQLite (`modernc.org/sqlite`) so cross-compilation and minimal Docker builds require no CGO.
  - Keep schema changes in numbered SQL migration files under `internal/db/migrations/` (embedded via `embed.FS` and auto-applied on startup in `internal/db/db.go`).
  - **Additive-only migrations:** prefer `CREATE TABLE` and `ADD COLUMN` (with safe defaults); avoid dropping or renaming active columns so rolling back to an older Git tag remains compatible with the live SQLite file.
  - All date calculations for **Daily Streak** and **SRS due dates** must use the configured user timezone (`APP_TIMEZONE`, default `Asia/Ho_Chi_Minh`), never raw server UTC.
- **Data Sync:** Strictly **1-way** from Google Sheets → SQLite.
  - Never write learning progress back to Google Sheets.
  - Ingestion must be **idempotent** (safe to re-run without duplicating words).
- **Frontend:** Responsive PWA under `web/`.
  - Must support iOS/iPadOS *Add to Home Screen* (`manifest.webmanifest`, `apple-mobile-web-app-capable`, `viewport-fit=cover`, CSS `env(safe-area-inset-*)`).
  - Use browser **Web Speech API** (`window.speechSynthesis`) for English pronunciation with graceful fallback if unavailable.

## 4. Directory Ownership

- `cmd/lexisprint/` — Wiring only (config, DB init, sync scheduler, HTTP server, graceful shutdown). No business logic.
- `internal/config/` — Typed config parsed from environment variables.
- `internal/db/` — SQLite connection lifecycle, migrations, and repository queries.
- `internal/srs/` — Pure, deterministic domain logic for Leitner Box transitions, due-card selection, Retention Check, 4-round card generation, scoring, and streak calculation. **Must have thorough unit tests.**
- `internal/sync/` — Google Sheets client, row parser/validator, and scheduled/manual sync runner.
- `internal/httpapi/` — HTTP handlers, JSON encoding/decoding, request validation, and static SPA fallback.
- `web/` — Frontend source and `web/dist` embedded build output.

## 5. Coding & Testing Conventions

- Follow **TDD (Red → Green → Refactor)** for both Backend services and Frontend UI — see `docs/develop.md` before writing code.
- Keep `internal/srs` free of HTTP or SQLite dependencies where practical so algorithms are fast and trivial to unit-test with deterministic clocks (`func() time.Time`).
- Every bug fix or algorithm change in `internal/srs` or `internal/sync` must include table-driven Go tests (`go test ./...`).
- Use structured logging (`log/slog`). Never log secrets, API keys, or Google service account credentials.
- Never commit `.env`, `*.db`, `*.db-wal`, `*.db-shm`, or service account JSON files.
- When opening a Pull Request that resolves GitHub issue(s), always include `Closes #<number>` (listing each resolved issue) in the PR description so GitHub automatically closes them on merge.
- Keep responses and code comments concise and clear.
