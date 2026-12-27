"""Chunked, resumable uploads for very large files (1–10 GB+).

Protocol:
  POST /api/uploads                    {filename, size, project_id?, fingerprint?}  → session (reuses an open one for the same fingerprint)
  PUT  /api/uploads/{id}/chunks/{n}    raw bytes of chunk n (streamed to disk at its offset; never held fully in RAM)
  GET  /api/uploads/{id}               → which chunks are already stored (client resumes by sending only missing ones)
  POST /api/uploads/{id}/complete      → validates (size, magic bytes, ffprobe), stores original read-only, queues proxy/thumbnail
  DELETE /api/uploads/{id}             → abort and delete the partial file
"""
from __future__ import annotations

import os
import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..jobs import enqueue
from ..models import Project, UploadChunk, UploadSession, User
from ..security import create_media_token, require_editor
from ..services.storage import ALLOWED_EXT, asset_to_dict, check_magic, kind_for, new_file, protect_original, register_asset, safe_filename

router = APIRouter(prefix="/api/uploads", tags=["uploads"])


class UploadInit(BaseModel):
    filename: str = Field(max_length=255)
    size: int = Field(gt=0)
    project_id: int | None = None
    fingerprint: str = Field(default="", max_length=255)
    role: str = Field(default="original")


def _part(sid: str) -> Path:
    return settings.dir("uploads") / f"{sid}.part"


def _session_dict(s: UploadSession, received: list[int]) -> dict:
    return {"id": s.id, "filename": s.filename, "size": s.size, "chunk_size": s.chunk_size, "total_chunks": s.total_chunks,
            "received": received, "status": s.status, "asset_id": s.asset_id}


def _get(db: Session, sid: str, user: User) -> UploadSession:
    s = db.get(UploadSession, sid)
    if not s or s.owner_id != user.id:
        raise HTTPException(404, "Upload session not found")
    return s


@router.post("")
def init_upload(body: UploadInit, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    name = safe_filename(body.filename)
    if Path(name).suffix.lower() not in ALLOWED_EXT:
        raise HTTPException(415, f"File type not allowed. Allowed: {', '.join(sorted(ALLOWED_EXT))}")
    kind_for(name)
    if body.size > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File exceeds the {settings.max_upload_mb} MB upload limit")
    if body.role not in ("original", "music", "background", "logo"):
        raise HTTPException(400, "Invalid role")
    if body.project_id is not None:
        p = db.get(Project, body.project_id)
        if not p or p.owner_id != user.id:
            raise HTTPException(404, "Project not found")
    free = shutil.disk_usage(settings.data_dir).free
    if free < body.size * 1.2:
        raise HTTPException(507, "Not enough free disk space for this upload")
    if body.fingerprint:
        existing = db.scalar(select(UploadSession).where(UploadSession.owner_id == user.id, UploadSession.fingerprint == body.fingerprint,
                                                         UploadSession.status == "open", UploadSession.size == body.size))
        if existing and _part(existing.id).exists():
            got = [i for (i,) in db.execute(select(UploadChunk.index).where(UploadChunk.upload_id == existing.id))]
            return _session_dict(existing, sorted(got))
    chunk = settings.chunk_size_mb * 1024 * 1024
    s = UploadSession(owner_id=user.id, project_id=body.project_id, filename=name, size=body.size, chunk_size=chunk,
                      total_chunks=(body.size + chunk - 1) // chunk, fingerprint=body.fingerprint, role=body.role)
    db.add(s)
    db.commit()
    with open(_part(s.id), "wb") as f:  # sparse pre-allocation; chunks are written at their offsets
        f.truncate(body.size)
    return _session_dict(s, [])


@router.get("/{sid}")
def upload_status(sid: str, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    s = _get(db, sid, user)
    got = [i for (i,) in db.execute(select(UploadChunk.index).where(UploadChunk.upload_id == sid))]
    return _session_dict(s, sorted(got))


@router.put("/{sid}/chunks/{index}")
async def put_chunk(sid: str, index: int, request: Request, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    s = _get(db, sid, user)
    if s.status != "open":
        raise HTTPException(409, f"Upload is {s.status}")
    if not 0 <= index < s.total_chunks:
        raise HTTPException(400, "Chunk index out of range")
    expected = s.chunk_size if index < s.total_chunks - 1 else s.size - s.chunk_size * (s.total_chunks - 1)
    offset = index * s.chunk_size
    written = 0
    first = b""
    fd = os.open(_part(sid), os.O_WRONLY | getattr(os, "O_BINARY", 0))
    try:
        os.lseek(fd, offset, os.SEEK_SET)
        async for data in request.stream():
            if written + len(data) > expected:
                raise HTTPException(400, "Chunk larger than expected")
            if index == 0 and len(first) < 64:
                first += data[:64 - len(first)]
            os.write(fd, data)
            written += len(data)
    finally:
        os.close(fd)
    if written != expected:
        raise HTTPException(400, f"Chunk size mismatch: got {written}, expected {expected}")
    if index == 0 and not check_magic(first, s.filename):
        s.status = "failed"
        db.commit()
        _part(sid).unlink(missing_ok=True)
        raise HTTPException(415, "File content does not match a supported media format")
    try:
        db.add(UploadChunk(upload_id=sid, index=index, size=written))
        db.commit()
    except IntegrityError:
        db.rollback()  # chunk re-sent after a dropped connection — already recorded
    count = db.scalar(select(func.count(UploadChunk.id)).where(UploadChunk.upload_id == sid))
    return {"index": index, "received": count, "total": s.total_chunks}


@router.post("/{sid}/complete")
def complete(sid: str, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    s = _get(db, sid, user)
    if s.status == "complete" and s.asset_id:
        from ..models import Asset
        return {"asset": asset_to_dict(db.get(Asset, s.asset_id), create_media_token(user.id, s.asset_id))}
    got = {i for (i,) in db.execute(select(UploadChunk.index).where(UploadChunk.upload_id == sid))}
    missing = [i for i in range(s.total_chunks) if i not in got]
    if missing:
        raise HTTPException(409, {"message": "Upload incomplete", "missing": missing[:200]})
    part = _part(sid)
    if part.stat().st_size != s.size:
        raise HTTPException(409, "Stored size mismatch")
    sub = "music" if s.role == "music" else "originals"
    dst = new_file(sub, Path(s.filename).suffix.lower(), Path(s.filename).stem)
    os.replace(part, dst)
    try:
        asset = register_asset(db, user.id, dst, s.filename, s.role, s.project_id)
    except HTTPException:
        dst.unlink(missing_ok=True)
        s.status = "failed"
        db.commit()
        raise
    except Exception as e:
        dst.unlink(missing_ok=True)
        s.status = "failed"
        db.commit()
        raise HTTPException(422, f"Could not read media file: {e}")
    protect_original(dst)
    s.status, s.asset_id = "complete", asset.id
    db.execute(delete(UploadChunk).where(UploadChunk.upload_id == sid))
    db.commit()
    if asset.kind in ("video", "image", "audio"):
        enqueue(user.id, "ingest", {"asset_id": asset.id}, s.project_id, title=f"Prepare: {asset.filename}")
    return {"asset": asset_to_dict(asset, create_media_token(user.id, asset.id))}


@router.delete("/{sid}")
def abort(sid: str, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    s = _get(db, sid, user)
    _part(sid).unlink(missing_ok=True)
    db.execute(delete(UploadChunk).where(UploadChunk.upload_id == sid))
    s.status = "failed"
    db.commit()
    return {"ok": True}
