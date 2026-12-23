# Environment Configuration & Database Setup

Configuration is read from environment variables or `backend/.env` (template: `backend/.env.example`). Environment variables take precedence over the file.

| Variable | Default | Purpose |
|---|---|---|
| `VS_DATA_DIR` | `backend/data` | All media, database, models, backups, logs |
| `VS_SECRET_KEY` | auto-generated into `data/.secret_key` | Signs login tokens; also derives the key that encrypts OAuth tokens. **Changing it logs everyone out and requires reconnecting social accounts** |
| `VS_ACCESS_TOKEN_MINUTES` | 720 | Login session length |
| `VS_ALLOW_REGISTRATION` | true | Allow self sign-up (the first account is always allowed and becomes admin) |
| `VS_PUBLIC_BASE_URL` | `http://localhost:8000` | Used to build OAuth redirect URIs |
| `VS_CORS_ORIGINS` | `http://localhost:5173` | Comma-separated origins for the dev UI |
| `VS_MAX_UPLOAD_MB` | 10240 | Per-file upload limit |
| `VS_CHUNK_SIZE_MB` | 8 | Upload chunk size |
| `VS_WORKER_THREADS` | 2 | Parallel background jobs |
| `VS_USE_HWACCEL` | true | Use GPU encoders when detected |
| `VS_PROXY_HEIGHT` | 540 | Preview proxy height |
| `VS_TEMP_MAX_AGE_HOURS` | 48 | Cleanup age for temp files and abandoned uploads |
| `VS_BACKUP_KEEP` | 14 | Number of daily DB backups kept |
| `VS_DATABASE_URL` | SQLite in data dir | e.g. `postgresql+psycopg://…` |
| `VS_WHISPER_MODEL` | small | Default speech model (Bengali auto-upgrades to large-v3-turbo; Hindi to medium) |
| `VS_WHISPER_DEVICE` | auto | `cpu`, `cuda` or `auto` |
| `ANTHROPIC_API_KEY` | — | Enables Claude content writing, translation, proofreading |
| `VS_ANTHROPIC_MODEL` | claude-opus-5-5 | Claude model id |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | — | YouTube publishing |
| `META_APP_ID` / `META_APP_SECRET` / `META_GRAPH_VERSION` | — / v21.0 | Facebook Pages & Instagram |
| `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET` | — | TikTok |
| `HF_HUB_DISABLE_XET` | set to 1 by the app | Plain-HTTPS model downloads (works behind more proxies) |
| `FFMPEG_BIN` / `FFPROBE_BIN` | from PATH | Custom FFmpeg location |

## Database

- **SQLite** (default): `data/studio.db` is created automatically on first start, with WAL mode for concurrent reads during renders. No setup is needed.
- **PostgreSQL:** install the driver with `pip install "psycopg[binary]"`, create an empty database, and set `VS_DATABASE_URL`. Tables are created on start.
- **Backups:** daily automatic copy (SQLite online backup API) to `data/backups/`, plus a manual button in Settings. The media folders (`originals`, `exports`, …) should be backed up with your normal file backup.

### Tables

`users`, `projects` (timeline JSON + AI edit plan), `assets` (every file with probe data), `upload_sessions`/`upload_chunks` (resumable uploads), `jobs` (queue, progress, results, errors), `transcripts` (segments with word timings), `content_drafts`, `social_accounts` (encrypted tokens), `oauth_states`, `publish_posts` (status and history), `app_settings` (brand profile).

## Data folder layout

```
data/
  originals/   uploaded footage (read-only, never modified)
  derived/     edited files (trim, enhance, background…)
  exports/     final renders + SRT sidecars
  proxies/     low-res preview copies
  thumbs/      thumbnails & filmstrips
  music/       uploaded and generated music
  voices/      Piper voice models
  models/      Whisper models
  fonts/       optional extra fonts
  uploads/     in-progress chunked uploads
  tmp/         per-job scratch space (auto-cleaned)
  backups/     database backups
  logs/        studio.log
```
