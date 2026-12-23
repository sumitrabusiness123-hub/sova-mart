from __future__ import annotations

import platform
import shutil

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..jobs import enqueue, job_to_dict
from ..maintenance import backup_database, cleanup_temp
from ..models import AppSetting, Asset, Job, Project, PublishPost, User
from ..publishers.platforms import configured_platforms
from ..repos_registry import with_installed_versions
from ..security import get_current_user, require_admin, require_editor
from ..services import ffmpeg, llm, tts
from ..services.content import DEFAULT_BRAND

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health")
def health():
    return {"ok": True}


def get_brand(db: Session) -> dict:
    row = db.get(AppSetting, "brand")
    return {**DEFAULT_BRAND, **((row.value if row else None) or {})}


@router.get("/settings")
def get_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"brand": get_brand(db), "max_upload_mb": settings.max_upload_mb, "chunk_size_mb": settings.chunk_size_mb,
            "whisper_model": settings.whisper_model, "use_hwaccel": settings.use_hwaccel, "llm_available": llm.available(),
            "anthropic_model": settings.anthropic_model if llm.available() else None,
            "publishing": configured_platforms(), "registration_open": settings.allow_registration, "role": user.role}


class BrandIn(BaseModel):
    name: str = ""
    location: str = ""
    category: str = ""
    website: str = ""
    phone: str = ""
    tone: str = ""


@router.put("/settings/brand")
def put_brand(body: BrandIn, _: User = Depends(require_editor), db: Session = Depends(get_db)):
    row = db.get(AppSetting, "brand")
    if row is None:
        row = AppSetting(key="brand", value={})
        db.add(row)
    row.value = {k: v for k, v in body.model_dump().items() if v}
    db.commit()
    return get_brand(db)


@router.get("/system")
def system_info(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    du = shutil.disk_usage(settings.data_dir)
    gpu = None
    try:
        import ctranslate2
        gpu = ctranslate2.get_cuda_device_count()
    except Exception:
        pass
    counts = {
        "projects": db.scalar(select(func.count(Project.id)).where(Project.owner_id == user.id)),
        "videos": db.scalar(select(func.count(Asset.id)).where(Asset.owner_id == user.id, Asset.kind == "video", Asset.role == "original")),
        "exports": db.scalar(select(func.count(Asset.id)).where(Asset.owner_id == user.id, Asset.role == "export")),
        "jobs_running": db.scalar(select(func.count(Job.id)).where(Job.owner_id == user.id, Job.status == "running")),
        "jobs_queued": db.scalar(select(func.count(Job.id)).where(Job.owner_id == user.id, Job.status == "queued")),
        "jobs_failed": db.scalar(select(func.count(Job.id)).where(Job.owner_id == user.id, Job.status == "failed")),
        "posts_published": db.scalar(select(func.count(PublishPost.id)).where(PublishPost.owner_id == user.id, PublishPost.status == "published")),
        "posts_scheduled": db.scalar(select(func.count(PublishPost.id)).where(PublishPost.owner_id == user.id,
                                                                              PublishPost.status.in_(["scheduled", "scheduled_on_platform"]))),
        "storage_bytes": db.scalar(select(func.coalesce(func.sum(Asset.size), 0)).where(Asset.owner_id == user.id)),
    }
    return {"ffmpeg": ffmpeg.ffmpeg_version(), "hw_encoders": ffmpeg.available_hw_encoders(), "cuda_devices": gpu,
            "python": platform.python_version(), "os": f"{platform.system()} {platform.release()}",
            "disk": {"total": du.total, "free": du.free}, "counts": counts, "llm_available": llm.available(),
            "voices": {k: sum(1 for v in vs if v["installed"]) for k, vs in tts.list_voices().items()}}


@router.get("/repos")
def repos(_: User = Depends(get_current_user)):
    return with_installed_versions()


@router.get("/admin/backups")
def list_backups(_: User = Depends(require_admin)):
    return [{"name": p.name, "size": p.stat().st_size, "modified": p.stat().st_mtime}
            for p in sorted(settings.dir("backups").glob("studio_*.db"), reverse=True)]


@router.post("/admin/backups")
def make_backup(_: User = Depends(require_admin)):
    p = backup_database()
    return {"name": p.name, "size": p.stat().st_size}


@router.get("/admin/backups/{name}")
def download_backup(name: str, _: User = Depends(require_admin)):
    p = (settings.dir("backups") / name).resolve()
    if p.parent != settings.dir("backups").resolve() or not p.is_file():
        raise HTTPException(404, "Backup not found")
    return FileResponse(p, filename=name, media_type="application/octet-stream")


@router.post("/admin/cleanup")
def cleanup(_: User = Depends(require_admin)):
    return cleanup_temp()


@router.get("/admin/logs")
def logs(_: User = Depends(require_admin), lines: int = 200):
    p = settings.dir("logs") / "studio.log"
    if not p.exists():
        return {"lines": []}
    with open(p, "rb") as f:
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - 200_000))
        data = f.read().decode("utf-8", errors="replace").splitlines()
    return {"lines": data[-min(lines, 2000):]}
