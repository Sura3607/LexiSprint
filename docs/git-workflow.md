# Git Workflow — LexiSprint

This document defines the branching, pull request, squash-merge, and semantic tagging rules for **LexiSprint**.

---

## 1. Branching & Pull Requests

- Never commit feature or bug-fix work directly to `main`; open a Pull Request targeting `main`.
- Use clear branch prefixes and conventional PR titles so release notes and version bumps are obvious:
  - `feat:` — new user-facing capability (`minor` or `major` bump)
  - `fix:` / `hotfix:` — bug fix or urgent production fix (`patch` bump)
  - `docs:` — documentation or spec updates (`patch` bump)
  - `ci:` / `chore:` — CI/CD, tooling, or maintenance (`patch` bump)
- All 6 CI checks (`Build`, `Unit Test (Go)`, `Unit Test (Web)`, `E2E Desktop`, `E2E iPhone`, `E2E iPad`) must pass before merging.

## 2. Mandatory Squash-and-Merge Policy

- The GitHub repository enforces **Squash and merge** only (`allow_squash_merge=true`, merge commits and rebase merges disabled, auto-delete branch on merge).
- Every PR (`feat`, `fix`, `docs`, `hotfix`, `ci`) lands on `main` as **exactly one atomic commit**.
- **Fast Rollback:** To roll back any merged PR, click **Revert** on the PR in GitHub (or run `git revert <commit-sha>`) and merge the revert PR.

## 3. Semantic Version Tagging (`MAJOR.MINOR.PATCH`)

Deployments never pull raw `main` commits automatically; they deploy strictly from **Git tags**:

| Environment | Tag Format | Example |
|---|---|---|
| **Test (Staging)** | `test-v<major>.<minor>.<patch>` | `test-v0.1.0`, `test-v0.1.1` |
| **Release (Production)** | `v<major>.<minor>.<patch>` | `v0.1.0`, `v1.0.0` |

### Version Number Meaning
- **`MAJOR` (`X.0.0`)** — Big update (major architectural or product milestone).
- **`MINOR` (`0.Y.0`)** — Routine improvements, enhancements, or incremental features.
- **`PATCH` (`0.0.Z`)** — Bug fixes, hotfixes, or documentation updates.

### Who Tags & How to Tag
- **Who:** Repository owner / release manager (or an AI agent when explicitly asked) after PRs are merged into `main`.
- **Option A — 1-Click GitHub Actions (Recommended):**
  1. Open **GitHub → Actions → `Create Version Tag (Test / Release)` → Run workflow**.
  2. Pick `environment` (`test` or `release`) and `bump` (`patch`, `minor`, or `major`).
  3. The workflow automatically computes the next tag from the latest matching tag on `main` and pushes it.
- **Option B — Local Git CLI:**
  ```bash
  git checkout main && git pull origin main
  git tag -a test-v0.1.1 -m "Fix audio playback on Edge"
  git push origin test-v0.1.1
  ```
