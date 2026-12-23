"""Maintenance: SQLite online backups, temp-file cleanup, expired upload sessions, publishing scheduler."""
from __future__ import annotations

import logging
import sqlite3
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import delete, select

from .config import settings
from .db import DATABASE_URL, session_scope
from .models import OAuthState, PublishPost, UploadChunk, UploadSession, utcnow

log = logging.getLogger("vs.maint")
_stop = threading.Event()


def backup_database() -> Path:
    """Consistent online backup using SQLite's backup API (safe while the app is running)."""
    if not DATABASE_URL.startswith("sqlite"):
        raise RuntimeError("Built-in backup supports SQLite; use pg_dump for PostgreSQL (see docs/DEPLOYMENT.md)")
    dst = settings.dir("backups") / f"studio_{datetime.now().strftime('%Y%m%d_%H%M%S')}.db"
    src = sqlite3.connect(str(settings.db_path))
    out = sqlite3.connect(str(dst))
    try:
        src.backup(out)
    finally:
        out.close()
        src.close()
    backups = sorted(settings.dir("backups").glob("studio_*.db"))
    for old in backups[:-settings.backup_keep]:
        old.unlink(missing_ok=True)
    log.info("Database backup written to %s", dst)
    return dst


def cleanup_temp() -> dict:
    """Remove stale job temp dirs and expired (abandoned) upload sessions. Never touches originals/derived/exports."""
    cutoff = time.time() - settings.temp_max_age_hours * 3600
    removed_dirs = 0
    for d in settings.dir("tmp").iterdir():
        try:
            if d.stat().st_mtime < cutoff:
                if d.is_dir():
                    import shutil
                    shutil.rmtree(d, ignore_errors=True)
                else:
                    d.unlink(missing_ok=True)
                removed_dirs += 1
        except FileNotFoundError:
            pass
    expired = 0
    limit = utcnow() - timedelta(hours=settings.temp_max_age_hours)
    with session_scope() as db:
        olds = db.scalars(select(UploadSession).where(UploadSession.status == "open", UploadSession.updated_at < limit)).all()
        for s in olds:
            (settings.dir("uploads") / f"{s.id}.part").unlink(missing_ok=True)
            db.execute(delete(UploadChunk).where(UploadChunk.upload_id == s.id))
            s.status = "expired"
            expired += 1
        db.execute(delete(OAuthState).where(OAuthState.created_at < utcnow() - timedelta(hours=1)))
    return {"temp_removed": removed_dirs, "uploads_expired": expired}


def due_posts() -> list[tuple[int, int]]:
    with session_scope() as db:
        rows = db.scalars(select(PublishPost).where(PublishPost.status == "scheduled", PublishPost.scheduled_at <= utcnow())).all()
        out = []
        for r in rows:
            r.status = "queued"
            out.append((r.id, r.owner_id))
        return out


def _loop() -> None:
    from .jobs import enqueue
    last_backup = 0.0
    last_cleanup = 0.0
    while not _stop.is_set():
        try:
            for post_id, owner in due_posts():
                enqueue(owner, "publish", {"post_id": post_id}, title=f"Publish post #{post_id}")
            now = time.time()
            if now - last_cleanup > 3600:
                cleanup_temp()
                last_cleanup = now
            if now - last_backup > 24 * 3600 and settings.db_path.exists():
                backup_database()
                last_backup = now
        except Exception:
            log.exception("maintenance loop error")
        _stop.wait(30)


def start() -> None:
    _stop.clear()
    threading.Thread(target=_loop, name="vs-maintenance", daemon=True).start()


def stop() -> None:
    _stop.set()
