# System Architecture — LexiSprint

## 1. High-Level Overview

LexiSprint is designed to compile into a **single Go binary** that embeds the compiled PWA frontend assets (`web/dist`) and stores all application state in a local **SQLite (WAL mode)** database mounted on persistent storage.

```mermaid
flowchart LR
    Gemini["Scheduled Gemini Job"] -->|Append new B1+/B2 rows| Sheet["Google Sheet (Inbox Queue)"]
    Sheet -->|1-way periodic / manual pull| SyncWorker["Go Sync Worker (internal/sync)"]
    SyncWorker -->|Idempotent upsert| SQLite[("SQLite WAL\n/data/lexisprint.db")]

    subgraph Binary["Single Go Binary (cmd/lexisprint)"]
        API["REST API\n(internal/httpapi)"]
        SRS["Leitner SRS & 4-Round Engine\n(internal/srs)"]
        Static["Embedded PWA Assets\n(web/embed.go)"]
        SyncWorker
    end

    API <--> SRS
    SRS <--> SQLite

    Desktop["Desktop Web"] -->|HTTPS| Binary
    iPhone["iPhone 12 Pro Max PWA"] -->|HTTPS| Binary
    iPad["iPad PWA"] -->|HTTPS| Binary
```

## 2. Key Architectural Decisions

1. **Single-Binary Deployment (`embed.FS`)**
   - `web/embed.go` embeds `web/dist/*` directly into the Go executable.
   - No separate Nginx/CDN container is required; the Go HTTP server serves `/api/*` and falls back to `index.html` for client-side PWA routes.
2. **Pure-Go SQLite in WAL Mode**
   - Target driver: `modernc.org/sqlite` (CGO-free) so `go build` produces a static binary cleanly across Windows, macOS, and Linux Docker images.
   - SQLite runs in WAL mode (`journal_mode=WAL`) with a single writer connection pool (`SetMaxOpenConns(1)` for writes or serialized transactions) to avoid `SQLITE_BUSY` errors while keeping reads fast.
3. **1-Way Sync Boundary**
   - Google Sheets acts strictly as an **append-only inbox queue** fed by Gemini's scheduled prompt.
   - SQLite is the **single source of truth** for SRS state, review history, and daily streaks across Desktop, iPhone, and iPad.
4. **Resumable Sessions Across Devices**
   - When a sprint starts, its generated 4-round plan is saved in `sessions.payload_json` and each answer is persisted to `review_logs`.
   - If you start a sprint on iPhone and finish on Desktop or iPad, the session resumes cleanly without losing progress.
5. **Timezone-Aware Scheduling**
   - All "today", `next_review_at`, and Daily Streak boundaries are computed in `APP_TIMEZONE` (default `Asia/Ho_Chi_Minh`) so morning sprints never split across UTC midnight.
