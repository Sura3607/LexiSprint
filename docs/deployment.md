# Deployment Guide — LexiSprint

Because LexiSprint stores its state in a local **SQLite (WAL)** file, the hosting target must provide **persistent disk storage** and **HTTPS** (required for iOS/iPadOS PWA *Add to Home Screen* and Service Worker).

---

## Priority 1: Fly.io (Recommended)

Fly.io runs the lightweight Go binary inside a tiny VM with a **Persistent Volume** and automatic HTTPS out of the box.

### First-Time Setup
```bash
# 1. Install flyctl and sign in
fly auth login

# 2. Launch app (uses existing fly.toml & Dockerfile)
fly launch --no-deploy

# 3. Create a 1GB persistent volume for SQLite
fly volumes create lexisprint_data --region sin --size 1

# 4. Set secrets / environment variables
fly secrets set \
  APP_AUTH_TOKEN="your-secret-passcode" \
  GOOGLE_SHEETS_CSV_URL="https://docs.google.com/spreadsheets/d/.../export?format=csv&gid=0"

# 5. Deploy
fly deploy
```

### Manual CD via GitHub Actions (`workflow_dispatch`)
Deployment is **not** triggered automatically on push to `main`. To deploy manually from GitHub:

1. Create a Fly deploy token for the app:
   ```bash
   fly tokens create deploy -x 999999h
   ```
2. Add it as a GitHub Repository Secret named `FLY_API_TOKEN` (`gh secret set FLY_API_TOKEN`).
3. Open **GitHub → Actions → CD — Deploy to Fly.io → Run workflow** (uses `.github/workflows/cd.yml`).

### Backup SQLite from Fly.io
```bash
fly ssh sftp get /data/lexisprint.db ./backup-lexisprint.db
```

---

## Priority 2: Personal VPS (Oracle Cloud Free / Hetzner / DigitalOcean) + Caddy

Run the Go binary via Docker or `systemd`, and put **Caddy** in front for zero-config automatic HTTPS.

### Example `Caddyfile`
```caddyfile
lexisprint.yourdomain.com {
    reverse_proxy 127.0.0.1:8080
}
```

### Backup SQLite on VPS
Use SQLite's online backup command (safe while WAL mode is active) in a daily cron job:
```bash
sqlite3 /var/lib/lexisprint/lexisprint.db ".backup '/var/backups/lexisprint-$(date +%F).db'"
```

---

## Priority 3: Railway / Render

1. Connect the GitHub repository (auto-detects `Dockerfile`).
2. Attach a **Persistent Volume / Disk** mounted at `/data`.
3. Set `SQLITE_PATH=/data/lexisprint.db`, `PORT=8080`, `APP_TIMEZONE=Asia/Ho_Chi_Minh`, and your Google Sheets env vars.
4. Deploy — HTTPS is provisioned automatically.
