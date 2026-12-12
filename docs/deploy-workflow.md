# Deploy Workflow — LexiSprint

LexiSprint uses **manual, tag-based Continuous Delivery (CD)** via GitHub Actions to two isolated **Fly.io** environments. Pushing to `main` never auto-deploys.

---

## 1. Environments

| Environment | URL | Fly.io App | Config File | Persistent Volume (SQLite) | Tag Pattern | GitHub Secret |
|---|---|---|---|---|---|---|
| **Test** | `https://lexisprint-test.fly.dev` | `lexisprint-test` | `fly.test.toml` | `lexisprint_test_data` (1GB, `sin`) | `test-vX.Y.Z` | `FLY_API_TOKEN_TEST` |
| **Release** | `https://lexisprint.fly.dev` | `lexisprint` | `fly.toml` | `lexisprint_data` (1GB, `sin`) | `vX.Y.Z` | `FLY_API_TOKEN` |

Each environment has its own isolated SQLite database volume and its own Fly deploy token so Test deployments cannot touch Release data or infrastructure.

---

## 2. GitHub Actions Workflows

| Workflow File | Name in Actions UI | Trigger | Purpose |
|---|---|---|---|
| `.github/workflows/cd.yml` | **CD — Deploy to Fly.io (By Tag)** | Manual (`workflow_dispatch`) | Selects `test` or `release`, checks out the latest matching tag (or a user-specified older tag for rollback), runs Go + Web tests, deploys to Fly.io, and checks `/api/health`. |
| `.github/workflows/stop-server.yml` | **CD — Stop Server (Fly.io)** | Manual (`workflow_dispatch`) | Stops `test`, `release`, or `all` when not needed:<br>• `scale-zero` (default): scales to 0 machines (stays completely off until next deploy; SQLite volume preserved).<br>• `stop`: stops running machines (auto-wakes on HTTP visit). |
| `.github/workflows/server-status.yml` | **Monitor — Daily Server Status** | Daily at 08:00 `Asia/Ho_Chi_Minh` (`0 1 * * *`) + manual | Queries Fly API (without pinging HTTP URLs, so stopped machines stay asleep) and prints a table of running/stopped machines and volumes in the workflow Summary. |

---

## 3. Standard Release & Rollback Procedure

### Deploy to Test (or Release)
1. Merge approved PR(s) into `main` (squash-only).
2. Create and push the Git tag manually (`test-vX.Y.Z` or `vX.Y.Z`) following `docs/git-workflow.md`.
3. Run **CD — Deploy to Fly.io (By Tag)** → choose `test` (or `release`), leave `tag` empty to auto-pick the latest tag → click **Run workflow**.

### Rollback in 1 Click
1. Run **CD — Deploy to Fly.io (By Tag)**.
2. Choose `environment` (`test` or `release`).
3. Enter the previous known-good tag (e.g. `test-v0.1.0` or `v0.1.0`) in the `tag` input → click **Run workflow**.

### SQLite Migration Safety
- Migrations under `internal/db/migrations/` are embedded into the Go binary (`embed.FS`) and applied automatically on boot (`internal/db/db.go`).
- **Additive-only rule:** Always prefer `CREATE TABLE` and `ADD COLUMN` with defaults — avoid dropping or renaming live columns so rolling back to a previous tag stays backward-compatible with the SQLite database.
- **Volume snapshots:** Fly.io automatically takes daily snapshots (5-day retention) for both `lexisprint_data` and `lexisprint_test_data` volumes for disaster recovery.

---

## 4. Secrets Separation

- **GitHub Actions Secrets** (deployment permissions only):
  - `FLY_API_TOKEN` — scoped to `lexisprint` (Release)
  - `FLY_API_TOKEN_TEST` — scoped to `lexisprint-test` (Test)
- **Fly.io Secrets** (runtime app secrets, stored encrypted per Fly app — never in GitHub):
  - `APP_PUBLIC_URL` (`https://lexisprint.fly.dev` or `https://lexisprint-test.fly.dev`)
  - `SESSION_SECRET` (unique 32-byte random key per environment)
  - `GOOGLE_OAUTH_CLIENT_ID` & `GOOGLE_OAUTH_CLIENT_SECRET`
  - Optional: `ALLOWED_EMAILS`, `GOOGLE_SHEETS_CSV_URL`
- **Google Cloud Console OAuth Client (`LexiSprint Web`):**
  - Authorized JS origins & `/api/auth/google/callback` redirect URIs must include `https://lexisprint.fly.dev`, `https://lexisprint-test.fly.dev`, and `http://localhost:8080`.
- **Local `.env`:** Local development only (`git`-ignored, never committed).
