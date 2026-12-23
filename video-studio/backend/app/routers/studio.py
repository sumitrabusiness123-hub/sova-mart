"""Projects, timeline, render queue, and every editing / AI tool endpoint (each enqueues a real job)."""
from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..jobs import enqueue, job_to_dict
from ..models import Asset, ContentDraft, Job, Project, Transcript, User, utcnow
from ..security import create_media_token, get_current_user, require_editor
from ..services import content as content_svc
from ..services import llm, presets, tts
from ..services.render import COLOR_PRESETS, TRANSITIONS, timeline_duration
from ..services.storage import asset_to_dict
from .assets import owned_asset

router = APIRouter(prefix="/api", tags=["studio"])


def owned_project(db: Session, pid: int, user: User) -> Project:
    p = db.get(Project, pid)
    if not p or p.owner_id != user.id:
        raise HTTPException(404, "Project not found")
    return p


def project_dict(p: Project, db: Session, user: User, full: bool = False) -> dict:
    d = {"id": p.id, "name": p.name, "description": p.description, "created_at": p.created_at.isoformat() + "Z",
         "updated_at": p.updated_at.isoformat() + "Z", "clip_count": len((p.timeline or {}).get("clips", [])),
         "duration": round(timeline_duration(db, p.timeline or {}), 2), "has_plan": bool(p.edit_plan)}
    cover = None
    for c in (p.timeline or {}).get("clips", []):
        a = db.get(Asset, c.get("asset_id"))
        if a and a.thumb_path:
            cover = f"/api/media/{a.id}/thumb?token={create_media_token(user.id, a.id)}"
            break
    d["cover"] = cover
    if full:
        d["timeline"] = p.timeline or {}
        d["edit_plan"] = p.edit_plan
        ids = {c.get("asset_id") for c in (p.timeline or {}).get("clips", [])} | {m.get("asset_id") for m in (p.timeline or {}).get("audio", [])}
        wm = ((p.timeline or {}).get("overlays") or {}).get("watermark") or {}
        if wm.get("asset_id"):
            ids.add(wm["asset_id"])
        d["assets"] = {a.id: asset_to_dict(a, create_media_token(user.id, a.id))
                       for a in db.scalars(select(Asset).where(Asset.id.in_([i for i in ids if i])))}
    return d


# ------------------------------------------------------------------ projects
class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""


@router.get("/projects")
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [project_dict(p, db, user) for p in db.scalars(select(Project).where(Project.owner_id == user.id).order_by(Project.updated_at.desc()))]


@router.post("/projects")
def create_project(body: ProjectIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = Project(owner_id=user.id, name=body.name, description=body.description,
                timeline={"settings": {"width": 1920, "height": 1080, "fps": 30, "fit": "fit"}, "clips": [], "audio": [],
                          "overlays": {"texts": [], "watermark": None}, "subtitles": None, "audio_master": {"normalize": True, "denoise": False}})
    db.add(p)
    db.commit()
    return project_dict(p, db, user, True)


@router.get("/projects/{pid}")
def get_project(pid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return project_dict(owned_project(db, pid, user), db, user, True)


class ProjectPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    timeline: dict[str, Any] | None = None


def validate_timeline(tl: dict, db: Session, user: User) -> dict:
    clips = tl.get("clips")
    if not isinstance(clips, list):
        raise HTTPException(400, "timeline.clips must be a list")
    if len(clips) > 2000:
        raise HTTPException(400, "Too many clips")
    for c in clips:
        a = owned_asset(db, int(c.get("asset_id", 0)), user)
        if a.kind not in ("video", "image"):
            raise HTTPException(400, f"Clip asset {a.id} must be a video or image")
        if a.kind == "video":
            tin, tout = float(c.get("in", 0)), float(c.get("out") or a.duration)
            if tin < 0 or tout <= tin or tin > a.duration + 0.05:
                raise HTTPException(400, f"Invalid in/out for clip {c.get('id')}")
        sp = float(c.get("speed", 1))
        if not 0.1 <= sp <= 10:
            raise HTTPException(400, "Speed must be between 0.1x and 10x")
        tr = c.get("transition")
        if tr and tr.get("type") not in (*TRANSITIONS, "none"):
            raise HTTPException(400, f"Unknown transition {tr.get('type')}")
        preset = (c.get("color") or {}).get("preset", "none")
        if preset and preset not in COLOR_PRESETS:
            raise HTTPException(400, f"Unknown colour preset {preset}")
    for m in tl.get("audio") or []:
        owned_asset(db, int(m.get("asset_id", 0)), user)
    return tl


@router.patch("/projects/{pid}")
def patch_project(pid: int, body: ProjectPatch, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = owned_project(db, pid, user)
    if body.name is not None:
        p.name = body.name
    if body.description is not None:
        p.description = body.description
    if body.timeline is not None:
        p.timeline = validate_timeline(body.timeline, db, user)
    p.updated_at = utcnow()
    db.commit()
    return project_dict(p, db, user, True)


@router.delete("/projects/{pid}")
def delete_project(pid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    """Deletes the project record only. Footage and renders stay in the library."""
    p = owned_project(db, pid, user)
    for a in db.scalars(select(Asset).where(Asset.project_id == pid)):
        a.project_id = None
    db.delete(p)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ jobs (rendering queue)
@router.get("/jobs")
def list_jobs(status: str | None = None, type: str | None = None, project_id: int | None = None, limit: int = 100,
              user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(Job).where(Job.owner_id == user.id)
    if status:
        stmt = stmt.where(Job.status.in_(status.split(",")))
    if type:
        stmt = stmt.where(Job.type.in_(type.split(",")))
    if project_id:
        stmt = stmt.where(Job.project_id == project_id)
    return [job_to_dict(j) for j in db.scalars(stmt.order_by(Job.id.desc()).limit(min(limit, 500)))]


@router.get("/jobs/{jid}")
def get_job(jid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    j = db.get(Job, jid)
    if not j or j.owner_id != user.id:
        raise HTTPException(404, "Job not found")
    d = job_to_dict(j)
    d["error_detail"] = j.error
    return d


@router.post("/jobs/{jid}/cancel")
def cancel_job(jid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    j = db.get(Job, jid)
    if not j or j.owner_id != user.id:
        raise HTTPException(404, "Job not found")
    if j.status == "queued":
        j.status, j.message = "cancelled", "Cancelled before start"
    elif j.status == "running":
        j.cancel_requested = True
    db.commit()
    return job_to_dict(j)


@router.post("/jobs/{jid}/retry")
def retry_job(jid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    j = db.get(Job, jid)
    if not j or j.owner_id != user.id:
        raise HTTPException(404, "Job not found")
    if j.status not in ("failed", "cancelled"):
        raise HTTPException(409, "Only failed or cancelled jobs can be retried")
    return job_to_dict(enqueue(user.id, j.type, j.params, j.project_id, title=j.title + " (retry)"))


def _job(user: User, jtype: str, params: dict, project_id: int | None = None, title: str = "") -> dict:
    return job_to_dict(enqueue(user.id, jtype, params, project_id, title or jtype))


# ------------------------------------------------------------------ export / render
class ExportIn(BaseModel):
    resolution: Literal["720p", "1080p", "2k", "4k"] = "1080p"
    fps: Literal[24, 25, 30, 50, 60] = 30
    container: Literal["mp4", "mov", "avi", "mkv", "webm"] = "mp4"
    quality: Literal["draft", "standard", "high", "max"] = "high"
    aspect: Literal["16:9", "9:16", "1:1", "4:5"] | None = None
    use_hw: bool = True


@router.post("/projects/{pid}/render")
def render(pid: int, body: ExportIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    p = owned_project(db, pid, user)
    if not (p.timeline or {}).get("clips"):
        raise HTTPException(400, "Add at least one clip to the timeline first")
    validate_timeline(p.timeline, db, user)
    return _job(user, "render", {"project_id": pid, **body.model_dump()}, pid,
                f"Export {p.name} · {body.resolution} {body.fps}fps {body.container.upper()}")


@router.get("/presets")
def get_presets():
    return {"platforms": presets.PLATFORMS, "resolutions": list(presets.RESOLUTIONS), "fps": presets.FPS_OPTIONS,
            "containers": presets.CONTAINERS, "transitions": TRANSITIONS, "color_presets": list(COLOR_PRESETS),
            "voices": tts.list_voices(), "llm_available": llm.available()}


# ------------------------------------------------------------------ manual quick operations
class QuickEditIn(BaseModel):
    asset_id: int
    op: Literal["trim", "remove_ranges", "speed", "crop_rotate", "color", "stabilize", "zoom", "effects"] = "trim"
    clip: dict[str, Any] = Field(default_factory=dict)
    ranges: list[list[float]] = Field(default_factory=list)
    overlays: dict[str, Any] = Field(default_factory=dict)
    resolution: str | None = None
    aspect: str | None = None
    normalize: bool = False


@router.post("/tools/quick-edit")
def quick_edit(body: QuickEditIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    if a.kind != "video":
        raise HTTPException(400, "Quick edits work on videos")
    wm = (body.overlays or {}).get("watermark") or {}
    if wm.get("asset_id"):
        owned_asset(db, int(wm["asset_id"]), user)
    return _job(user, "quick_edit", body.model_dump(), a.project_id, f"{body.op.replace('_', ' ').title()}: {a.filename}")


class MergeIn(BaseModel):
    asset_ids: list[int] = Field(min_length=2)
    transition: str = "fade"
    transition_duration: float = 0.5
    name: str = "Merged video"
    resolution: Literal["720p", "1080p", "2k", "4k"] = "1080p"
    aspect: Literal["16:9", "9:16", "1:1", "4:5"] = "16:9"


@router.post("/tools/merge")
def merge(body: MergeIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    for i in body.asset_ids:
        owned_asset(db, i, user)
    clips = [{"asset_id": i, "in": 0, "out": None, "transition": {"type": body.transition, "duration": body.transition_duration}}
             for i in body.asset_ids]
    p = Project(owner_id=user.id, name=body.name, timeline={"settings": {"fit": "blur"}, "clips": clips, "audio": [],
                                                           "audio_master": {"normalize": True}})
    db.add(p)
    db.commit()
    return _job(user, "render", {"project_id": p.id, "resolution": body.resolution, "aspect": body.aspect, "fps": 30, "container": "mp4"},
                p.id, f"Merge {len(clips)} clips")


class SplitIn(BaseModel):
    asset_id: int
    at: float


@router.post("/tools/split")
def split(body: SplitIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    return _job(user, "split", body.model_dump(), a.project_id, f"Split {a.filename} at {body.at:.1f}s")


class AssetOnly(BaseModel):
    asset_id: int
    params: dict[str, Any] = Field(default_factory=dict)


@router.post("/tools/compress")
def compress(body: AssetOnly, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    return _job(user, "compress", {"asset_id": a.id, **body.params}, a.project_id, f"Compress {a.filename}")


@router.post("/tools/analyze")
def analyze(body: AssetOnly, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    return _job(user, "analyze", {"asset_id": a.id, **body.params}, a.project_id, f"Analyse scenes & silence: {a.filename}")


# ------------------------------------------------------------------ AI auto editor
class AutoEditIn(BaseModel):
    asset_id: int
    project_id: int | None = None
    mode: Literal["auto", "plan"] = "auto"
    options: dict[str, Any] = Field(default_factory=dict)


@router.post("/ai/autoedit")
def autoedit(body: AutoEditIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    if a.kind != "video":
        raise HTTPException(400, "Auto edit needs a video")
    if body.project_id:
        owned_project(db, body.project_id, user)
    return _job(user, "autoedit", body.model_dump(), body.project_id,
                f"AI {'auto edit' if body.mode == 'auto' else 'edit plan'}: {a.filename}")


# ------------------------------------------------------------------ speech / subtitles
class TranscribeIn(BaseModel):
    asset_id: int
    language: Literal["", "bn", "hi", "en"] | str = ""
    model: str | None = None
    task: Literal["transcribe", "translate"] = "transcribe"


@router.post("/ai/transcribe")
def transcribe(body: TranscribeIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    return _job(user, "transcribe", body.model_dump(), a.project_id, f"Transcribe {a.filename}")


class TranslateIn(BaseModel):
    transcript_id: int
    target: Literal["bn", "hi", "en"]


@router.post("/ai/translate")
def translate(body: TranslateIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    t = db.get(Transcript, body.transcript_id)
    if not t or t.owner_id != user.id:
        raise HTTPException(404, "Transcript not found")
    if not llm.available():
        raise HTTPException(412, "Translation needs ANTHROPIC_API_KEY in backend/.env (or use Whisper 'translate' for → English)")
    return _job(user, "translate_transcript", body.model_dump(), title=f"Translate subtitles → {body.target}")


class CorrectIn(BaseModel):
    transcript_id: int
    context: str = ""


@router.post("/ai/correct-transcript")
def correct(body: CorrectIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    t = db.get(Transcript, body.transcript_id)
    if not t or t.owner_id != user.id:
        raise HTTPException(404, "Transcript not found")
    if not llm.available():
        raise HTTPException(412, "AI proofreading needs ANTHROPIC_API_KEY in backend/.env")
    return _job(user, "correct_transcript", body.model_dump(), title="AI proofread subtitles")


class SubsToProject(BaseModel):
    transcript_id: int
    burn: bool = True
    style: dict[str, Any] = Field(default_factory=dict)


@router.post("/projects/{pid}/subtitles")
def subtitles_to_project(pid: int, body: SubsToProject, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    """Attach a transcript to the project's timeline; cues are re-timed onto the edited clips."""
    from ..services import subtitles as subs
    p = owned_project(db, pid, user)
    t = db.get(Transcript, body.transcript_id)
    if not t or t.owner_id != user.id:
        raise HTTPException(404, "Transcript not found")
    tl = dict(p.timeline or {})
    cues_src = subs.build_cues(t.segments)
    out, acc = [], 0.0
    for c in tl.get("clips", []):
        a = db.get(Asset, c.get("asset_id"))
        if not a:
            continue
        if a.id == t.asset_id:
            tin, tout = float(c.get("in", 0)), float(c.get("out") or a.duration)
            sp = float(c.get("speed", 1))
            for cue in cues_src:
                s, e = max(cue["start"], tin), min(cue["end"], tout)
                if e - s > 0.15:
                    out.append({"start": round(acc + (s - tin) / sp, 3), "end": round(acc + (e - tin) / sp, 3), "text": cue["text"]})
        from ..services.render import clip_duration
        acc += clip_duration(c, a)
        tr = c.get("transition") or {}
        if tr.get("type", "none") != "none":
            acc -= float(tr.get("duration", 0.5))
    if not out:
        raise HTTPException(400, "None of the timeline clips come from this transcript's video")
    tl["subtitles"] = {"cues": out, "burn": body.burn, "language": t.language, "style": body.style}
    p.timeline = tl
    p.updated_at = utcnow()
    db.commit()
    return {"ok": True, "cues": len(out)}


# ------------------------------------------------------------------ audio / voice
class AudioEnhanceIn(BaseModel):
    asset_id: int
    options: dict[str, Any] = Field(default_factory=lambda: {"denoise": True, "voice_enhance": True, "echo_reduce": False, "normalize": True})


@router.post("/ai/audio-enhance")
def audio_enhance(body: AudioEnhanceIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    return _job(user, "audio_enhance", body.model_dump(), a.project_id, f"Enhance audio: {a.filename}")


class VoiceoverIn(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    language: Literal["bn", "hi", "en"] = "bn"
    voice: str | None = None
    rate: float = Field(1.0, ge=0.5, le=2.0)
    engines: list[str] | None = None
    mix_into_asset_id: int | None = None
    start: float = 0.0
    mode: Literal["duck", "replace"] = "duck"


@router.post("/ai/voiceover")
def voiceover(body: VoiceoverIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    if body.mix_into_asset_id:
        owned_asset(db, body.mix_into_asset_id, user)
    return _job(user, "voiceover", body.model_dump(), title=f"Voice-over ({body.language})")


class DubIn(BaseModel):
    asset_id: int
    transcript_id: int
    language: Literal["bn", "hi", "en"]
    voice: str | None = None
    rate: float = 1.0
    mode: Literal["duck", "replace"] = "duck"
    engines: list[str] | None = None


@router.post("/ai/dub")
def dub(body: DubIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    t = db.get(Transcript, body.transcript_id)
    if not t or t.owner_id != user.id:
        raise HTTPException(404, "Transcript not found")
    if t.language != body.language and not llm.available():
        raise HTTPException(412, "Dubbing into another language needs ANTHROPIC_API_KEY for translation "
                                 "(or translate/edit the transcript yourself first)")
    return _job(user, "dub", body.model_dump(), a.project_id, f"Dub {a.filename} → {body.language}")


class MusicBedIn(BaseModel):
    duration: float = Field(60, gt=1, le=3600)
    mood: Literal["warm", "upbeat", "calm"] = "warm"


@router.post("/ai/music-bed")
def music_bed(body: MusicBedIn, user: User = Depends(require_editor)):
    return _job(user, "music_bed", body.model_dump(), title=f"Generate {body.mood} music bed")


# ------------------------------------------------------------------ background
class BackgroundIn(BaseModel):
    asset_id: int
    method: Literal["ai", "chroma"] = "ai"
    background: dict[str, Any] = Field(default_factory=lambda: {"type": "blur"})
    key_color: str = "0x00FF00"
    similarity: float = Field(0.15, ge=0.01, le=0.6)
    blend: float = Field(0.06, ge=0.0, le=0.5)
    model: str = "u2net_human_seg"
    every_n: int = Field(2, ge=1, le=6)
    mask_width: int = Field(320, ge=160, le=1024)


@router.post("/ai/background")
def bg(body: BackgroundIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    if body.background.get("asset_id"):
        owned_asset(db, int(body.background["asset_id"]), user)
    return _job(user, "background", body.model_dump(), a.project_id,
                f"{'AI background' if body.method == 'ai' else 'Green-screen'} replace: {a.filename}")


# ------------------------------------------------------------------ thumbnails / social
class ThumbIn(BaseModel):
    asset_id: int
    at: float | None = None
    title: str = ""
    subtitle: str = ""
    size: Literal["youtube", "square", "vertical", "facebook", "portrait"] = "youtube"
    style: dict[str, Any] = Field(default_factory=dict)


@router.post("/ai/thumbnail")
def thumbnail(body: ThumbIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    a = owned_asset(db, body.asset_id, user)
    return _job(user, "thumbnail", body.model_dump(), a.project_id, f"Thumbnail: {a.filename}")


class ResizeIn(BaseModel):
    asset_id: int | None = None
    project_id: int | None = None
    platforms: list[str] = Field(min_length=1)
    fit: Literal["smart", "blur", "fit", "fill"] = "smart"
    resolution: Literal["720p", "1080p", "2k", "4k"] = "1080p"
    enforce_limits: bool = True


@router.post("/ai/social-resize")
def social_resize(body: ResizeIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    if not body.asset_id and not body.project_id:
        raise HTTPException(400, "Choose a video or a project")
    if body.asset_id:
        owned_asset(db, body.asset_id, user)
    if body.project_id:
        owned_project(db, body.project_id, user)
    bad = [p for p in body.platforms if p not in presets.PLATFORMS]
    if bad:
        raise HTTPException(400, f"Unknown platforms: {bad}")
    return _job(user, "social_resize", body.model_dump(), body.project_id, f"Social versions: {', '.join(body.platforms)}")


# ------------------------------------------------------------------ content writer
class ContentIn(BaseModel):
    project_id: int | None = None
    transcript_id: int | None = None
    topic: str = ""
    language: Literal["bn", "hi", "en"] = "bn"
    platform_focus: str = ""
    brand: dict[str, str] = Field(default_factory=dict)


@router.post("/ai/content")
def write_content(body: ContentIn, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    text = ""
    if body.transcript_id:
        t = db.get(Transcript, body.transcript_id)
        if not t or t.owner_id != user.id:
            raise HTTPException(404, "Transcript not found")
        text = " ".join(s["text"] for s in t.segments)
    from .system import get_brand
    brand = {**get_brand(db), **{k: v for k, v in body.brand.items() if v}}
    try:
        data, gen = content_svc.generate(body.topic, text, body.language, brand, body.platform_focus)
    except Exception as e:
        raise HTTPException(502, f"Content generation failed: {e}")
    d = ContentDraft(owner_id=user.id, project_id=body.project_id, language=body.language, generator=gen,
                     data={**data, "topic": body.topic})
    db.add(d)
    db.commit()
    return {"id": d.id, "language": d.language, "generator": gen, "data": d.data}


@router.get("/content")
def list_content(project_id: int | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(ContentDraft).where(ContentDraft.owner_id == user.id)
    if project_id:
        stmt = stmt.where(ContentDraft.project_id == project_id)
    return [{"id": d.id, "language": d.language, "generator": d.generator, "data": d.data, "project_id": d.project_id,
             "updated_at": d.updated_at.isoformat() + "Z"} for d in db.scalars(stmt.order_by(ContentDraft.id.desc()).limit(100))]


class ContentPatch(BaseModel):
    data: dict[str, Any]


@router.put("/content/{cid}")
def save_content(cid: int, body: ContentPatch, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    d = db.get(ContentDraft, cid)
    if not d or d.owner_id != user.id:
        raise HTTPException(404, "Draft not found")
    d.data = body.data
    d.updated_at = utcnow()
    db.commit()
    return {"ok": True}


@router.delete("/content/{cid}")
def delete_content(cid: int, user: User = Depends(require_editor), db: Session = Depends(get_db)):
    d = db.get(ContentDraft, cid)
    if not d or d.owner_id != user.id:
        raise HTTPException(404, "Draft not found")
    db.delete(d)
    db.commit()
    return {"ok": True}
