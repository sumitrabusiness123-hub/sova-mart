"""File storage helpers: safe names, path resolution, validation, asset registration."""
from __future__ import annotations

import os
import re
import shutil
import stat
import unicodedata
import uuid
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Asset
from . import ffmpeg

VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mkv", ".avi", ".webm", ".mts", ".m2ts", ".3gp", ".flv", ".wmv", ".mpg", ".mpeg", ".ts"}
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".opus", ".flac", ".wma"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
SUB_EXT = {".srt", ".vtt", ".ass"}
ALLOWED_EXT = VIDEO_EXT | AUDIO_EXT | IMAGE_EXT | SUB_EXT

# Leading "magic" bytes for a sanity check on the first chunk (container formats vary, so this is permissive).
_MAGIC = [
    (4, b"ftyp"), (0, b"\x1a\x45\xdf\xa3"), (0, b"RIFF"), (0, b"ID3"), (0, b"OggS"), (0, b"fLaC"),
    (0, b"\xff\xd8\xff"), (0, b"\x89PNG"), (0, b"GIF8"), (0, b"\x00\x00\x01\xba"), (0, b"\x00\x00\x01\xb3"),
    (0, b"FLV"), (0, b"\x30\x26\xb2\x75"), (0, b"\x47"), (0, b"\xff\xf1"), (0, b"\xff\xf9"), (0, b"\xff\xfb"),
    (0, b"\xff\xf3"), (0, b"\xff\xf2"), (0, b"#!AMR"), (8, b"WEBP"),
]


def safe_filename(name: str) -> str:
    name = unicodedata.normalize("NFC", Path(name).name)
    name = re.sub(r"[\x00-\x1f<>:\"/\\|?*]", "_", name).strip(" .") or "file"
    return name[:180]


def kind_for(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext in VIDEO_EXT:
        return "video"
    if ext in AUDIO_EXT:
        return "audio"
    if ext in IMAGE_EXT:
        return "image"
    if ext in SUB_EXT:
        return "subtitle"
    raise HTTPException(415, f"File type {ext or '(none)'} is not allowed")


def check_magic(first_bytes: bytes, filename: str) -> bool:
    if Path(filename).suffix.lower() in SUB_EXT:
        try:
            first_bytes[:2048].decode("utf-8")
            return True
        except UnicodeDecodeError:
            return first_bytes.startswith(b"\xef\xbb\xbf")
    return any(first_bytes[off:off + len(sig)] == sig for off, sig in _MAGIC)


def abs_path(rel: str | None) -> Path:
    if not rel:
        raise HTTPException(404, "File missing")
    p = (settings.data_dir / rel).resolve()
    if settings.data_dir not in p.parents and p != settings.data_dir:
        raise HTTPException(400, "Invalid path")
    return p


def rel_path(p: Path) -> str:
    return str(p.resolve().relative_to(settings.data_dir)).replace(os.sep, "/")


def new_file(subdir: str, suffix: str, stem: str = "") -> Path:
    stem = re.sub(r"[^A-Za-z0-9_-]+", "_", stem)[:40]
    d = settings.dir(subdir)
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{stem + '_' if stem else ''}{uuid.uuid4().hex[:12]}{suffix}"


def job_tmp_dir(job_id: int | str) -> Path:
    d = settings.dir("tmp") / f"job_{job_id}"
    d.mkdir(parents=True, exist_ok=True)
    return d


def cleanup_dir(d: Path) -> None:
    shutil.rmtree(d, ignore_errors=True)


def protect_original(p: Path) -> None:
    """Originals are made read-only on disk so no code path can overwrite them."""
    try:
        p.chmod(stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH)
    except OSError:
        pass


def register_asset(db: Session, owner_id: int, path: Path, filename: str, role: str, project_id: int | None = None,
                   parent_id: int | None = None, meta: dict | None = None, kind: str | None = None) -> Asset:
    """Probe a file and create an Asset row for it."""
    k = kind or kind_for(filename)
    a = Asset(owner_id=owner_id, project_id=project_id, parent_id=parent_id, kind=k, role=role,
              filename=safe_filename(filename), path=rel_path(path), size=path.stat().st_size, meta=meta or {})
    if k in ("video", "audio", "image"):
        pr = ffmpeg.probe(path)
        if k == "video" and not pr.has_video:
            if pr.has_audio:
                a.kind = "audio"
            else:
                raise HTTPException(422, "File contains no playable video or audio stream")
        if k == "audio" and not pr.has_audio:
            raise HTTPException(422, "File contains no audio stream")
        w, h = pr.display_size
        a.duration, a.width, a.height, a.fps = pr.duration, w, h, pr.fps
        a.has_video, a.has_audio = pr.has_video and k != "audio", pr.has_audio
        a.codec = pr.vcodec or pr.acodec
        a.meta = {**(a.meta or {}), "format": pr.format_name, "rotation": pr.rotation, "vcodec": pr.vcodec, "acodec": pr.acodec}
        if k == "image":
            a.duration, a.has_audio = 0.0, False
    db.add(a)
    db.flush()
    return a


def asset_to_dict(a: Asset, media_token: str | None = None) -> dict:
    base = f"/api/media/{a.id}"
    return {
        "id": a.id, "kind": a.kind, "role": a.role, "filename": a.filename, "size": a.size, "duration": a.duration,
        "width": a.width, "height": a.height, "fps": a.fps, "has_audio": a.has_audio, "has_video": a.has_video,
        "codec": a.codec, "project_id": a.project_id, "parent_id": a.parent_id, "meta": a.meta,
        "has_proxy": bool(a.proxy_path), "has_thumb": bool(a.thumb_path),
        "created_at": a.created_at.isoformat() + "Z" if a.created_at else None,
        "urls": ({"file": f"{base}/file?token={media_token}", "proxy": f"{base}/proxy?token={media_token}",
                  "thumb": f"{base}/thumb?token={media_token}", "filmstrip": f"{base}/filmstrip?token={media_token}",
                  "srt": f"{base}/srt?token={media_token}", "download": f"{base}/file?download=1&token={media_token}"}
                 if media_token else {}),
    }
