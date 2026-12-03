from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Asset, Transcript, User
from ..security import create_media_token, get_current_user, media_user, require_editor
from ..services import subtitles
from ..services.storage import abs_path, asset_to_dict

router = APIRouter(prefix="/api", tags=["assets"])

MIME = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska",
        ".avi": "video/x-msvideo", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg",
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".srt": "text/plain"}


def owned_asset(db: Session, asset_id: int, user: User) -> Asset:
    a = db.get(Asset, asset_id)
    if not a or a.owner_id != user.id:
        raise HTTPException(404, "Asset not found")
    return a


@router.get("/assets")
def list_assets(project_id: int | None = None, kind: str | None = None, role: str | None = None, q: str | None = None,
                include_hidden: bool = False, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(Asset).where(Asset.owner_id == user.id)
    if project_id is not None:
        stmt = stmt.where(Asset.project_id == project_id)
    if kind:
        stmt = stmt.where(Asset.kind == kind)
    if role:
        stmt = stmt.where(Asset.role.in_(role.split(",")))
    if q:
        stmt = stmt.where(Asset.filename.ilike(f"%{q}%"))
    if not include_hidden:
        stmt = stmt.where(Asset.hidden.is_(False))
    rows = db.scalars(stmt.order_by(Asset.id.desc()).limit(500)).all()
    return [asset_to_dict(a, create_media_token(user.id, a.id)) for a in rows]


@router.get("/assets/{asset_id}")
def get_asset(asset_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    a = owned_asset(db, asset_id, user)
    d = asset_to_dict(a, create_media_token(user.id, a.id))
    d["transcripts"] = [{"id": t.id, "language": t.language, "source": t.source, "segments": len(t.segments),
                         "created_at": t.created_at.isoformat() + "Z"}
                        for t in db.scalars(select(Transcript).where(Transcript.asset_id == a.id).order_by(Transcript.id.desc()))]
    return d


class AssetPatch(BaseModel):
    filename: str | None = None
    project_id: int | None = None
    hidden: bool | None = None


@router.patch("/assets/{asset_id}")
def patch_asset(asset_id: int, body: AssetPatch, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, asset_id, user)
    if body.filename:
        a.filename = Path(body.filename).name[:255]
    if body.project_id is not None:
        a.project_id = body.project_id or None
    if body.hidden is not None:
        a.hidden = body.hidden
    db.commit()
    return asset_to_dict(a, create_media_token(user.id, a.id))


@router.delete("/assets/{asset_id}")
def delete_asset(asset_id: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    """Derived files (renders, exports, thumbnails) can be deleted. Original uploads are NEVER deleted — only hidden."""
    a = owned_asset(db, asset_id, user)
    if a.role in ("original",):
        a.hidden = True
        db.commit()
        return {"ok": True, "hidden": True, "message": "Original footage is protected; it was hidden, not deleted."}
    for rel in (a.path, a.proxy_path, a.thumb_path):
        if rel:
            try:
                abs_path(rel).unlink(missing_ok=True)
            except HTTPException:
                pass
    db.delete(a)
    db.commit()
    return {"ok": True, "deleted": True}


def _send(path: Path, download: bool, filename: str):
    if not path.is_file():
        raise HTTPException(404, "File not available yet")
    media_type = MIME.get(path.suffix.lower(), "application/octet-stream")
    return FileResponse(path, media_type=media_type, filename=filename if download else None,
                        content_disposition_type="attachment" if download else "inline")


@router.get("/media/{asset_id}/{variant}")
def media(asset_id: int, variant: str, download: bool = False, mu: tuple = Depends(media_user), db: Session = Depends(get_db)):
    """Range-capable streaming (FileResponse supports HTTP Range) for <video> preview and downloads."""
    user, token_aid = mu
    if token_aid != asset_id:
        raise HTTPException(403, "Token not valid for this asset")
    a = owned_asset(db, asset_id, user)
    if variant == "file":
        return _send(abs_path(a.path), download, a.filename)
    if variant == "proxy":
        return _send(abs_path(a.proxy_path) if a.proxy_path else abs_path(a.path), False, a.filename)
    if variant == "thumb":
        return _send(abs_path(a.thumb_path), False, "thumb.jpg")
    if variant == "filmstrip":
        return _send(abs_path((a.meta or {}).get("filmstrip")), False, "strip.jpg")
    if variant == "srt":
        return _send(abs_path((a.meta or {}).get("srt_path")), True, Path(a.filename).stem + ".srt")
    raise HTTPException(404, "Unknown variant")


# ------------------------------------------------------------------ transcripts / subtitles
def owned_transcript(db: Session, tid: int, user: User) -> Transcript:
    t = db.get(Transcript, tid)
    if not t or t.owner_id != user.id:
        raise HTTPException(404, "Transcript not found")
    return t


@router.get("/transcripts/{tid}")
def get_transcript(tid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = owned_transcript(db, tid, user)
    return {"id": t.id, "asset_id": t.asset_id, "language": t.language, "source": t.source,
            "segments": [{k: v for k, v in s.items() if k != "words"} for s in t.segments],
            "cues": subtitles.build_cues(t.segments)}


class TranscriptEdit(BaseModel):
    segments: list[dict]
    language: str | None = None


@router.put("/transcripts/{tid}")
def edit_transcript(tid: int, body: TranscriptEdit, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    t = owned_transcript(db, tid, user)
    clean = []
    for s in body.segments:
        try:
            st, en, tx = float(s["start"]), float(s["end"]), str(s["text"]).strip()
        except (KeyError, ValueError, TypeError):
            raise HTTPException(400, "Each segment needs start, end and text")
        if en <= st:
            raise HTTPException(400, f"Segment end must be after start ({st})")
        if tx:
            clean.append({"start": round(st, 3), "end": round(en, 3), "text": tx})
    t.segments = sorted(clean, key=lambda s: s["start"])
    t.source = "edited"
    if body.language:
        t.language = body.language
    db.commit()
    return {"ok": True, "segments": len(t.segments)}


class TimingFix(BaseModel):
    offset: float = 0.0
    scale: float = 1.0


@router.post("/transcripts/{tid}/timing")
def fix_timing(tid: int, body: TimingFix, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    """Subtitle timing correction: shift by offset seconds and/or stretch by scale (frame-rate drift)."""
    t = owned_transcript(db, tid, user)
    if not 0.5 <= body.scale <= 2.0 or abs(body.offset) > 3600:
        raise HTTPException(400, "Offset or scale out of range")
    t.segments = [{**s, "start": round(max(0, s["start"] * body.scale + body.offset), 3), "end": round(max(0, s["end"] * body.scale + body.offset), 3),
                   **({"words": [{**w, "start": round(max(0, w["start"] * body.scale + body.offset), 3),
                                  "end": round(max(0, w["end"] * body.scale + body.offset), 3)} for w in s.get("words", [])]} if s.get("words") else {})}
                  for s in t.segments]
    db.commit()
    return {"ok": True}


@router.get("/transcripts/{tid}/export", response_class=PlainTextResponse)
def export_subs(tid: int, fmt: str = Query("srt", pattern="^(srt|vtt|txt)$"), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = owned_transcript(db, tid, user)
    cues = subtitles.build_cues(t.segments)
    body = subtitles.to_srt(cues) if fmt == "srt" else subtitles.to_vtt(cues) if fmt == "vtt" else "\n".join(c["text"] for c in cues)
    return PlainTextResponse(body, headers={"Content-Disposition": f'attachment; filename="subtitles_{t.language}.{fmt}"'})


class SubImport(BaseModel):
    asset_id: int
    language: str = ""
    content: str


@router.post("/transcripts/import")
def import_subs(body: SubImport, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    owned_asset(db, body.asset_id, user)
    try:
        cues = subtitles.parse_srt_vtt(body.content)
    except ValueError as e:
        raise HTTPException(400, str(e))
    if not cues:
        raise HTTPException(400, "No subtitle cues found")
    t = Transcript(owner_id=user.id, asset_id=body.asset_id, language=body.language, source="edited", segments=cues)
    db.add(t)
    db.commit()
    return {"id": t.id, "segments": len(cues)}
