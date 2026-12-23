# Deployment

## Option A — single PC (shop computer)

Use `start.bat` (Windows) or `./start.sh` (Linux/macOS). The server listens on `127.0.0.1:8000`, so only that PC can open it.

To let other PCs on the shop network use it:
1. Change `--host 127.0.0.1` to `--host 0.0.0.0` in the start script.
2. Open port 8000 in the firewall.
3. Set `VS_PUBLIC_BASE_URL=http://<pc-ip>:8000` in `backend/.env`.

## Option B — Docker (Linux server / VPS)

Copy `backend/.env.example` to `backend/.env` and edit it, then:

```bash
cd video-studio && docker compose up -d --build
```

- Data (videos, database, models, backups) lives in the `studio-data` volume.
- For an NVIDIA GPU, install `nvidia-container-toolkit` and uncomment the `deploy` block in `docker-compose.yml`.
- Logs:

```bash
docker compose logs -f studio
```

## HTTPS (required for Meta/TikTok OAuth in production)

Put a reverse proxy in front of the app. Example with Caddy (automatic certificates):

```
studio.example.com {
    request_body {
        max_size 64MB
    }
    reverse_proxy 127.0.0.1:8000
}
```

Uploads are sent in 8 MB chunks, so the proxy's body limit only needs to be larger than one chunk, not the whole file. Then set `VS_PUBLIC_BASE_URL=https://studio.example.com` and `VS_CORS_ORIGINS=https://studio.example.com`.

For nginx, use `client_max_body_size 64m;` and `proxy_read_timeout 600s;`.

## Production checklist

- [ ] `VS_SECRET_KEY` set to a long random value: `python -c "import secrets;print(secrets.token_urlsafe(48))"`
- [ ] `VS_ALLOW_REGISTRATION=false` after creating accounts (admins add users in Settings)
- [ ] HTTPS enabled; the `.env` file is readable only by the service user
- [ ] Back up the whole data directory regularly (the database is also backed up daily to `data/backups`)
- [ ] Enough disk: about 3–4× the size of the footage you keep (original + proxy + renders)
- [ ] Platform apps reviewed and approved (see [API_SETUP.md](API_SETUP.md))

## PostgreSQL (optional)

```bash
pip install "psycopg[binary]"
```

Then set `VS_DATABASE_URL=postgresql+psycopg://user:pass@host:5432/sovastudio`. Tables are created automatically on start. Use `pg_dump` for backups; the built-in backup button covers SQLite only.

## Scaling notes

- `VS_WORKER_THREADS` sets how many jobs run in parallel. Each render uses several CPU cores, so 2 is right for 4–8 cores.
- For several render machines, the job handlers in `app/tasks.py` are plain functions and can be moved to Celery workers with Redis as broker. Shared storage (NFS/S3-mounted) is then required for `VS_DATA_DIR`.
