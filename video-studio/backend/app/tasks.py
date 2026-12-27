"""Background job handlers — each one is a real processing pipeline run by the job queue."""
from __future__ import annotations

import json
import logging
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
from sqlalchemy import select

from .config import settings
from .db import SessionLocal, session_scope
from .jobs import JobContext, register
from .models import Asset, Project, PublishPost, SocialAccount, Transcript, utcnow
from .security import decrypt_secret, encrypt_secret
from .services import analysis, audio, autoedit, background, content, ffmpeg, media, presets, subtitles, thumbnails, transcription, tts
from .services.render import OutputSpec, render_timeline, timeline_duration
from .services.storage import abs_path, cleanup_dir, job_tmp_dir, new_file, register_asset, rel_path

log = logging.getLogger("vs.tasks")


def _asset(asset_id: int, owner_id: int) -> Asset:
    with session_scope() as db:
        a = db.get(Asset, int(asset_id))
        if a is None or a.owner_id != owner_id:
            raise ValueError(f"Asset {asset_id} not found")
        db.expunge(a)
        return a


def _register(ctx: JobContext, path: Path, filename: str, role: str, parent_id: int | None = None, meta: dict | None = None,
              project_id: int | None = None, kind: str | None = None, ingest: bool = True) -> dict:
    with session_scope() as db:
        a = register_asset(db, ctx.owner_id, path, filename, role, project_id or ctx.project_id, parent_id,
                           {**(meta or {}), "job_id": ctx.job_id}, kind)
        aid, akind = a.id, a.kind
        if akind in ("video", "image"):
            try:
                thumb = media.make_thumbnail(path, a.duration) if akind == "video" else media.image_thumbnail(path)
                a.thumb_path = rel_path(thumb)
            except Exception as e:  # thumbnail is cosmetic
                log.warning("thumbnail failed: %s", e)
    if ingest and akind == "video":
        from .jobs import enqueue
        enqueue(ctx.owner_id, "ingest", {"asset_id": aid, "skip_thumb": True}, ctx.project_id, title=f"Prepare proxy: {filename}")
    return {"asset_id": aid, "filename": filename}


def _tl_duration(tl: dict) -> float:
    db = SessionLocal()
    try:
        return timeline_duration(db, tl)
    finally:
        db.close()


# ------------------------------------------------------------------------------------------ ingest
@register("ingest")
def ingest(ctx: JobContext) -> dict:
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    src = abs_path(a.path)
    updates: dict[str, Any] = {}
    meta = dict(a.meta or {})
    if a.kind == "video":
        if not ctx.params.get("skip_thumb") or not a.thumb_path:
            updates["thumb_path"] = rel_path(media.make_thumbnail(src, a.duration))
        ctx.stage(0.0, 0.8, "Creating preview proxy")
        updates["proxy_path"] = rel_path(media.make_proxy(src, a.duration, ctx.progress, ctx.check_cancel))
        ctx.stage(0.8, 0.9, "Building timeline filmstrip")
        try:
            meta["filmstrip"] = rel_path(media.filmstrip(abs_path(updates["proxy_path"]), a.duration, count=min(40, max(8, int(a.duration / 3)))))
        except ffmpeg.FFmpegError as e:
            log.warning("filmstrip failed: %s", e)
    elif a.kind == "image":
        updates["thumb_path"] = rel_path(media.image_thumbnail(src))
    if a.has_audio:
        ctx.stage(0.9, 1.0, "Computing waveform")
        meta["waveform"] = media.waveform_peaks(src, 600)
    with session_scope() as db:
        row = db.get(Asset, a.id)
        for k, v in updates.items():
            setattr(row, k, v)
        row.meta = meta
    return {"asset_id": a.id}


# ------------------------------------------------------------------------------------------ analysis
@register("analyze")
def analyze(ctx: JobContext) -> dict:
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    src = abs_path(a.path)
    res: dict[str, Any] = {}
    if a.has_audio:
        ctx.stage(0.0, 0.3, "Detecting silence")
        floor = ctx.params.get("noise_db") or analysis.adaptive_noise_floor(src)
        sil = analysis.detect_silence(src, floor, float(ctx.params.get("min_silence", 0.6)), a.duration)
        res["noise_floor_db"] = floor
        res["silences"] = [[round(x, 3), round(y, 3)] for x, y in sil]
        res["loudness"] = audio.loudness_stats(src)
    if a.kind == "video":
        ctx.stage(0.3, 1.0, "Detecting scenes")
        sc = analysis.detect_scenes(src, float(ctx.params.get("threshold", 27.0)))
        res["scenes"] = [[round(x, 3), round(y, 3)] for x, y in sc]
    with session_scope() as db:
        row = db.get(Asset, a.id)
        row.meta = {**(row.meta or {}), "analysis": res}
    return res


@register("transcribe")
def transcribe_job(ctx: JobContext) -> dict:
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    if not a.has_audio:
        raise ValueError("This file has no audio to transcribe")
    ctx.progress(0.01, "Loading speech model (first run downloads it)", force=True)
    res = transcription.transcribe(abs_path(a.path), a.duration, ctx.params.get("language") or None, ctx.params.get("model") or None,
                                   ctx.params.get("task", "transcribe"), ctx.progress, ctx.check_cancel)
    with session_scope() as db:
        t = Transcript(owner_id=ctx.owner_id, asset_id=a.id, language=res["language"] if res["task"] == "transcribe" else "en",
                       source="whisper", segments=res["segments"])
        db.add(t)
        db.flush()
        tid = t.id
    return {"transcript_id": tid, "language": res["language"], "model": res["model"], "segments": len(res["segments"])}


def _transcript_lines(t: Transcript) -> list[str]:
    return [s["text"] for s in t.segments]


@register("translate_transcript")
def translate_transcript(ctx: JobContext) -> dict:
    from .services import llm
    with session_scope() as db:
        t = db.get(Transcript, int(ctx.params["transcript_id"]))
        if t is None or t.owner_id != ctx.owner_id:
            raise ValueError("Transcript not found")
        db.expunge(t)
    target = ctx.params["target"]
    ctx.progress(0.1, f"Translating {len(t.segments)} lines to {target}", force=True)
    lines = llm.translate_lines(_transcript_lines(t), target, t.language)
    segs = [{"start": s["start"], "end": s["end"], "text": txt} for s, txt in zip(t.segments, lines)]
    with session_scope() as db:
        nt = Transcript(owner_id=ctx.owner_id, asset_id=t.asset_id, language=target, source="translated", segments=segs)
        db.add(nt)
        db.flush()
        return {"transcript_id": nt.id, "language": target}


@register("correct_transcript")
def correct_transcript(ctx: JobContext) -> dict:
    from .services import llm
    with session_scope() as db:
        t = db.get(Transcript, int(ctx.params["transcript_id"]))
        if t is None or t.owner_id != ctx.owner_id:
            raise ValueError("Transcript not found")
        db.expunge(t)
    ctx.progress(0.1, "AI proofreading transcript", force=True)
    lines = llm.correct_lines(_transcript_lines(t), t.language, ctx.params.get("context", ""))
    segs = [{**{k: v for k, v in s.items() if k != "words"}, "text": txt} for s, txt in zip(t.segments, lines)]
    with session_scope() as db:
        nt = Transcript(owner_id=ctx.owner_id, asset_id=t.asset_id, language=t.language, source="edited", segments=segs)
        db.add(nt)
        db.flush()
        return {"transcript_id": nt.id}


# ------------------------------------------------------------------------------------------ rendering / export
def _spec(params: dict, timeline: dict) -> OutputSpec:
    st = timeline.get("settings") or {}
    res = presets.RESOLUTIONS.get(str(params.get("resolution", "1080p")).lower(), 1080)
    aspect = params.get("aspect")
    if not aspect:
        w0, h0 = int(st.get("width", 1920)), int(st.get("height", 1080))
        aspect = min(presets.ASPECTS, key=lambda k: abs(presets.ASPECTS[k][0] / presets.ASPECTS[k][1] - w0 / max(h0, 1)))
    w, h = presets.dims(aspect, res)
    return OutputSpec(width=w, height=h, fps=float(params.get("fps") or st.get("fps") or 30),
                      container=params.get("container", "mp4"), quality=params.get("quality", "high"),
                      use_hw=bool(params.get("use_hw", settings.use_hwaccel)))


def _subtitle_file(timeline: dict, spec: OutputSpec, tmp: Path) -> tuple[Path | None, list[dict]]:
    sub = timeline.get("subtitles") or {}
    cues = sub.get("cues") or []
    if not cues:
        return None, []
    path = tmp / "subs.ass"
    subtitles.write(path, subtitles.to_ass(cues, spec.width, spec.height, sub.get("style"), sub.get("language", "")))
    return (path if sub.get("burn", True) else None), cues


def render_project_timeline(ctx: JobContext, timeline: dict, params: dict, label: str, role: str = "export",
                            span: tuple[float, float] = (0.0, 1.0)) -> dict:
    spec = _spec(params, timeline)
    tmp = job_tmp_dir(f"{ctx.job_id}_{uuid.uuid4().hex[:6]}")
    try:
        sub_path, cues = _subtitle_file(timeline, spec, tmp)
        out = new_file("exports", f".{spec.container}", label)
        ctx.stage(span[0], span[1], "Rendering")
        db = SessionLocal()
        try:
            dur = render_timeline(db, timeline, spec, out, tmp, sub_path,
                                  progress=lambda f, m: ctx.progress(f, m), cancel_check=ctx.check_cancel)
        finally:
            db.close()
        meta = {"export": {"width": spec.width, "height": spec.height, "fps": spec.fps, "container": spec.container,
                           "quality": spec.quality, "platform": params.get("platform"),
                           "encoder": ffmpeg.video_encoder_args("h264", spec.quality, spec.use_hw)[1]}}
        if cues:
            srt = new_file("exports", ".srt", label)
            subtitles.write(srt, subtitles.to_srt(cues))
            meta["srt_path"] = rel_path(srt)
        reg = _register(ctx, out, f"{label}.{spec.container}", role, meta=meta, ingest=False)
        reg["duration"] = round(dur, 2)
        return reg
    finally:
        cleanup_dir(tmp)


@register("render")
def render_job(ctx: JobContext) -> dict:
    with session_scope() as db:
        p = db.get(Project, int(ctx.params["project_id"]))
        if p is None or p.owner_id != ctx.owner_id:
            raise ValueError("Project not found")
        timeline, name = dict(p.timeline or {}), p.name
    label = f"{name}_{ctx.params.get('platform') or ctx.params.get('resolution', '1080p')}"
    return render_project_timeline(ctx, timeline, ctx.params, label)


@register("quick_edit")
def quick_edit(ctx: JobContext) -> dict:
    """One-shot operations on a single asset (trim, cut out ranges, speed, crop/rotate, colour, stabilise, compress...)
    implemented as a small timeline so they share the tested render engine."""
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    op = ctx.params.get("op", "trim")
    base = {k: v for k, v in (ctx.params.get("clip") or {}).items()}
    keep: list[tuple[float, float]]
    if op == "remove_ranges":
        cut = sorted((float(x), float(y)) for x, y in ctx.params.get("ranges", []))
        keep, cur = [], 0.0
        for x, y in cut:
            if x > cur:
                keep.append((cur, x))
            cur = max(cur, y)
        if cur < a.duration:
            keep.append((cur, a.duration))
    else:
        keep = [(float(base.get("in", 0)), float(base.get("out") or a.duration))]
    clips = [{**base, "asset_id": a.id, "in": x, "out": y} for x, y in keep if y - x > 0.05]
    tl = {"settings": {"width": a.width, "height": a.height, "fps": a.fps or 30, "fit": "fit"}, "clips": clips,
          "audio_master": {"normalize": bool(ctx.params.get("normalize", False))},
          "overlays": ctx.params.get("overlays") or {}}
    params = {"resolution": ctx.params.get("resolution") or _closest_res(a), "fps": ctx.params.get("fps") or round(a.fps or 30),
              "container": ctx.params.get("container", "mp4"), "quality": ctx.params.get("quality", "high"),
              "aspect": ctx.params.get("aspect") or _aspect_of(a, base)}
    res = render_project_timeline(ctx, tl, params, f"{Path(a.filename).stem}_{op}", role="derived")
    with session_scope() as db:
        db.get(Asset, res["asset_id"]).parent_id = a.id
    return res


def _closest_res(a: Asset) -> str:
    short = min(a.width, a.height) if a.width and a.height else 1080
    return min(presets.RESOLUTIONS, key=lambda k: abs(presets.RESOLUTIONS[k] - short))


def _aspect_of(a: Asset, clip: dict) -> str:
    w, h = (a.width or 16), (a.height or 9)
    if int(clip.get("rotate", 0)) % 180 == 90:
        w, h = h, w
    crop = clip.get("crop")
    if crop:
        w, h = w * float(crop.get("w", 1)), h * float(crop.get("h", 1))
    return min(presets.ASPECTS, key=lambda k: abs(presets.ASPECTS[k][0] / presets.ASPECTS[k][1] - w / max(h, 1)))


@register("split")
def split_job(ctx: JobContext) -> dict:
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    t = float(ctx.params["at"])
    if not 0 < t < a.duration:
        raise ValueError("Split point must be inside the clip")
    out = []
    for i, (x, y) in enumerate([(0.0, t), (t, a.duration)]):
        dst = new_file("derived", Path(a.filename).suffix or ".mp4", f"{Path(a.filename).stem}_part{i + 1}")
        ctx.stage(i / 2, (i + 1) / 2, f"Writing part {i + 1}")
        ffmpeg.run(["-ss", f"{x:.3f}", "-t", f"{y - x:.3f}", "-i", abs_path(a.path), "-map", "0:v:0?", "-map", "0:a:0?",
                    *ffmpeg.video_encoder_args("h264", "high", settings.use_hwaccel), "-c:a", "aac", "-b:a", "192k", dst],
                   duration=y - x, on_progress=ctx.progress, cancel_check=ctx.check_cancel)
        out.append(_register(ctx, dst, dst.name, "derived", parent_id=a.id))
    return {"parts": out}


@register("compress")
def compress_job(ctx: JobContext) -> dict:
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    h = int(ctx.params.get("height", min(a.height or 1080, 1080)))
    crf = int(ctx.params.get("crf", 26))
    dst = new_file("derived", ".mp4", f"{Path(a.filename).stem}_compressed")
    ffmpeg.run(["-i", abs_path(a.path), "-map", "0:v:0", "-map", "0:a:0?", "-vf", f"{ffmpeg.SQUARE_PIXELS},scale=-2:'min({h},ih)'",
                "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
                "-movflags", "+faststart", dst], duration=a.duration, on_progress=ctx.progress, cancel_check=ctx.check_cancel)
    res = _register(ctx, dst, dst.name, "derived", parent_id=a.id)
    res["saved_bytes"] = a.size - dst.stat().st_size
    return res


# ------------------------------------------------------------------------------------------ AI auto editor
def _ensure_transcript(ctx: JobContext, a: Asset, language: str | None, span: tuple[float, float]) -> Transcript | None:
    with session_scope() as db:
        t = db.scalars(select(Transcript).where(Transcript.asset_id == a.id, Transcript.source.in_(["whisper", "edited"]))
                       .order_by(Transcript.id.desc())).first()
        if t:
            db.expunge(t)
            return t
    if not a.has_audio:
        return None
    ctx.stage(*span, "Transcribing speech (Whisper)")
    res = transcription.transcribe(abs_path(a.path), a.duration, language, None, "transcribe", ctx.progress, ctx.check_cancel)
    with session_scope() as db:
        t = Transcript(owner_id=ctx.owner_id, asset_id=a.id, language=res["language"], source="whisper", segments=res["segments"])
        db.add(t)
        db.flush()
        db.expunge(t)
        return t


@register("autoedit")
def autoedit_job(ctx: JobContext) -> dict:
    p = ctx.params
    a = _asset(p["asset_id"], ctx.owner_id)
    if a.kind != "video":
        raise ValueError("Auto edit needs a video")
    src = abs_path(a.path)
    opts = dict(p.get("options") or {})

    t = _ensure_transcript(ctx, a, opts.get("language"), (0.0, 0.35)) if opts.get("use_transcript", True) else None
    words = [w for s in (t.segments if t else []) for w in s.get("words", [])]

    ctx.stage(0.35, 0.45, "Detecting silence and pauses")
    if a.has_audio:
        floor = opts.get("noise_db") or analysis.adaptive_noise_floor(src)
        sil = analysis.detect_silence(src, floor, float(opts.get("min_silence", 0.55)), a.duration)
        speech = analysis.speech_ranges(sil, a.duration)
        energy = analysis.audio_energy(src, 0.1)
    else:
        sil, speech, energy = [], [(0.0, a.duration)], np.zeros(0)
    if not opts.get("remove_silence", True):
        speech = [(0.0, a.duration)]
    ctx.stage(0.45, 0.6, "Detecting scenes")
    scenes = analysis.detect_scenes(src, float(opts.get("scene_threshold", 27.0)))

    ctx.stage(0.6, 0.62, "Building editing plan")
    padded = autoedit.pad_and_merge(speech, a.duration, merge_gap=float(opts.get("merge_gap", 0.35)))
    kept, removed = autoedit.build_ranges(padded, words, energy, 0.1, opts.get("remove_fillers", True), opts.get("remove_retakes", True))
    removed = autoedit.silence_removed_list(padded, a.duration) + removed
    kept = autoedit.fit_target(kept, float(opts["target_duration"]) if opts.get("target_duration") else None, removed)
    if not kept:
        raise ValueError("Nothing left after removing silence — try a lower silence threshold")

    # Opening hook / title & content via the content writer (Claude if configured, template otherwise)
    lang = (t.language if t else None) or opts.get("language") or "en"
    lang = lang if lang in ("bn", "hi", "en") else "en"
    transcript_text = " ".join(s["text"] for s in (t.segments if t else []))
    brand = opts.get("brand") or {}
    copy, generator = content.generate(opts.get("topic", ""), transcript_text, lang, brand)
    if opts.get("opening", True) and not opts.get("intro_text"):
        opts["intro_text"] = (copy.get("opening_hooks") or [""])[0][:60]

    aspect = opts.get("aspect") or "auto"
    if aspect == "auto":  # match the source orientation (phone videos are usually 9:16)
        aspect = min(presets.ASPECTS, key=lambda k: abs(presets.ASPECTS[k][0] / presets.ASPECTS[k][1] - a.width / max(a.height, 1)))
        opts["aspect"] = aspect
    res = presets.RESOLUTIONS.get(opts.get("resolution", "1080p"), 1080)
    W, H = presets.dims(aspect, res)
    fps = float(opts.get("fps") or round(a.fps or 30))
    src_ratio, dst_ratio = a.width / max(a.height, 1), W / H
    if abs(src_ratio - dst_ratio) > 0.05 and src_ratio > dst_ratio:
        opts["fit"] = "smart"  # e.g. 16:9 footage → 9:16 output: follow the speaker's face
    tl = autoedit.plan_timeline(a.id, a.duration, kept, scenes, opts, W, H, fps)
    if opts.get("fit") == "smart":
        fx = analysis.subject_focus_x(src, 0, a.duration)
        for c in tl["clips"]:
            c["focus_x"] = analysis.crop_focus_for_fill(a.width, a.height, W, H, fx)

    # Subtitles re-timed to the cut
    if opts.get("subtitles", True) and t and t.segments:
        cues = subtitles.retime_to_cuts(subtitles.build_cues(t.segments, max_chars=32 if H > W else 42),
                                        [(r.start, r.end) for r in kept])
        tl["subtitles"] = {"cues": cues, "burn": True, "language": lang, "style": {"position": "bottom", "box": False}}

    # Ending card
    if opts.get("ending", True):
        ctx.stage(0.62, 0.64, "Designing end card")
        best = thumbnails.score_frames(src, a.duration, 10)
        card = new_file("derived", ".jpg", "endcard")
        size = "vertical" if H > W else ("square" if W == H else ("portrait" if aspect == "4:5" else "youtube"))
        thumbnails.compose(src, best[0]["time"] if best else 0, card, brand.get("name") or content.DEFAULT_BRAND["name"],
                           (copy.get("cta") or [""])[0], size)
        card_reg = _register(ctx, card, "end_card.jpg", "derived", parent_id=a.id, kind="image", ingest=False)
        if tl["clips"]:
            tl["clips"][-1]["transition"] = {"type": "fadeblack", "duration": 0.6}
        tl["clips"].append({"id": uuid.uuid4().hex[:8], "asset_id": card_reg["asset_id"], "image_duration": 3.5,
                            "zoom": {"type": "in", "amount": 1.06}, "fade_out": 0.6, "label": "End card"})

    # Music bed
    music_id = opts.get("music_asset_id")
    if opts.get("music", True) and not music_id:
        total = _tl_duration(tl) + 1
        bed = new_file("music", ".m4a", "music_bed")
        audio.generate_music_bed(bed, total, opts.get("music_mood", "warm"))
        music_id = _register(ctx, bed, "AI music bed.m4a", "music", parent_id=a.id, kind="audio", ingest=False)["asset_id"]
    if music_id:
        tl["audio"] = [{"asset_id": int(music_id), "start": 0, "volume": float(opts.get("music_volume", 0.35)), "duck": True,
                        "loop": True, "fade_in": 1.0, "fade_out": 2.5}]

    summary = autoedit.summarize(a.duration, kept, removed, sil)
    plan = {"summary": summary, "content": copy, "content_generator": generator, "language": lang, "options": opts,
            "transcript_id": t.id if t else None, "scenes": [[round(x, 2), round(y, 2)] for x, y in scenes],
            "created_at": datetime.utcnow().isoformat() + "Z"}

    with session_scope() as db:
        proj = db.get(Project, int(ctx.project_id)) if ctx.project_id else None
        if proj is None:
            proj = Project(owner_id=ctx.owner_id, name=f"Auto edit – {Path(a.filename).stem}")
            db.add(proj)
            db.flush()
        proj.timeline, proj.edit_plan = tl, plan
        proj_id = proj.id
    ctx.project_id = proj_id

    result: dict[str, Any] = {"project_id": proj_id, "summary": {k: v for k, v in summary.items() if k not in ("kept", "removed")}}
    if p.get("mode", "auto") == "auto":
        result["export"] = render_project_timeline(ctx, tl, {"resolution": opts.get("resolution", "1080p"), "fps": fps,
                                                             "aspect": aspect, "container": opts.get("container", "mp4"),
                                                             "quality": opts.get("quality", "high")},
                                                   f"autoedit_{Path(a.filename).stem}", span=(0.64, 1.0))
    return result


# ------------------------------------------------------------------------------------------ audio
@register("audio_enhance")
def audio_enhance(ctx: JobContext) -> dict:
    a = _asset(ctx.params["asset_id"], ctx.owner_id)
    if not a.has_audio:
        raise ValueError("No audio stream to enhance")
    suffix = ".mp4" if a.kind == "video" else ".m4a"
    dst = new_file("derived", suffix, f"{Path(a.filename).stem}_enhanced")
    ctx.progress(0.02, "Measuring loudness", force=True)
    before = audio.loudness_stats(abs_path(a.path))
    info = audio.enhance(abs_path(a.path), dst, a.duration, ctx.params.get("options") or {}, a.kind == "video", ctx.progress, ctx.check_cancel)
    after = audio.loudness_stats(dst)
    res = _register(ctx, dst, dst.name, "derived", parent_id=a.id, meta={"audio_enhance": {**info, "before": before, "after": after}},
                    ingest=a.kind == "video")
    res.update({"before": before, "after": after})
    return res


@register("music_bed")
def music_bed(ctx: JobContext) -> dict:
    dur = float(ctx.params.get("duration", 60))
    out = new_file("music", ".m4a", "music_bed")
    audio.generate_music_bed(out, dur, ctx.params.get("mood", "warm"))
    return _register(ctx, out, f"AI music bed ({ctx.params.get('mood', 'warm')}).m4a", "music", kind="audio", ingest=False)


@register("voiceover")
def voiceover(ctx: JobContext) -> dict:
    p = ctx.params
    out = new_file("derived", ".wav", f"voiceover_{p.get('language', 'en')}")
    info = tts.synthesize(p["text"], p.get("language", "en"), out, p.get("voice"), float(p.get("rate", 1.0)), p.get("engines"))
    m4a = out.with_suffix(".m4a")
    ffmpeg.run_capture(["-i", out, "-c:a", "aac", "-b:a", "192k", m4a], timeout=600)
    out.unlink(missing_ok=True)
    res = _register(ctx, m4a, f"Voice-over ({p.get('language', 'en')}).m4a", "voiceover", meta={"tts": info, "text": p["text"][:2000]},
                    kind="audio", ingest=False)
    if p.get("mix_into_asset_id"):
        res["mixed"] = _mix_voice(ctx, int(p["mix_into_asset_id"]), m4a, float(p.get("start", 0)), p.get("mode", "duck"))
    res["tts"] = info
    return res


def _mix_voice(ctx: JobContext, video_id: int, voice: Path, start: float, mode: str) -> dict:
    v = _asset(video_id, ctx.owner_id)
    dst = new_file("derived", ".mp4", f"{Path(v.filename).stem}_voiceover")
    ms = int(start * 1000)
    if mode == "replace" or not v.has_audio:
        g = f"[1:a]adelay={ms}|{ms},aresample=48000,apad[a]"
    else:
        g = (f"[1:a]adelay={ms}|{ms},aresample=48000,aformat=channel_layouts=stereo,asplit=2[vo][sc];"
             f"[0:a]aresample=48000,aformat=channel_layouts=stereo[orig];"
             f"[orig][sc]sidechaincompress=threshold=0.02:ratio=10:attack=10:release=300[duck];"
             f"[duck][vo]amix=inputs=2:duration=first:normalize=0[a]")
    ffmpeg.run(["-i", abs_path(v.path), "-i", voice, "-filter_complex", g, "-map", "0:v:0", "-map", "[a]", "-c:v", "copy",
                "-c:a", "aac", "-b:a", "192k", "-t", f"{v.duration:.3f}", "-movflags", "+faststart", dst],
               duration=v.duration, on_progress=ctx.progress, cancel_check=ctx.check_cancel)
    return _register(ctx, dst, dst.name, "derived", parent_id=v.id)


@register("dub")
def dub_job(ctx: JobContext) -> dict:
    """Dubbing: (translated) transcript lines are synthesised one by one, fitted into their time slots,
    placed on a new voice track, and mixed over the ducked (or removed) original dialogue."""
    p = ctx.params
    a = _asset(p["asset_id"], ctx.owner_id)
    target = p.get("language", "bn")
    with session_scope() as db:
        t = db.get(Transcript, int(p["transcript_id"])) if p.get("transcript_id") else None
        if t is None or t.owner_id != ctx.owner_id:
            raise ValueError("Transcript not found — transcribe the video first")
        db.expunge(t)
    cues = subtitles.build_cues(t.segments, max_chars=80, max_dur=8.0)
    if t.language != target:
        from .services import llm
        ctx.progress(0.02, f"Translating to {target}", force=True)
        lines = llm.translate_lines([c["text"] for c in cues], target, t.language)
        cues = [{**c, "text": txt} for c, txt in zip(cues, lines)]
    tmp = job_tmp_dir(ctx.job_id)
    try:
        parts = []
        for i, c in enumerate(cues):
            ctx.progress(0.05 + 0.75 * i / max(1, len(cues)), f"Synthesising line {i + 1}/{len(cues)}")
            raw = tmp / f"l{i:04d}.wav"
            tts.synthesize(c["text"], target, raw, p.get("voice"), float(p.get("rate", 1.0)), p.get("engines"))
            slot = (cues[i + 1]["start"] if i + 1 < len(cues) else a.duration) - c["start"]
            fit = tmp / f"f{i:04d}.wav"
            tts.fit_to_duration(raw, fit, max(0.4, slot - 0.05))
            parts.append((fit, c["start"]))
        inputs, chains = [], []
        for j, (f, st) in enumerate(parts):
            inputs += ["-i", str(f)]
            ms = int(st * 1000)
            chains.append(f"[{j}:a]adelay={ms}|{ms},aformat=sample_rates=48000:channel_layouts=stereo[d{j}]")
        mix = "".join(f"[d{j}]" for j in range(len(parts)))
        voice = tmp / "voice.wav"
        ffmpeg.run([*inputs, "-filter_complex", ";".join(chains) + f";{mix}amix=inputs={len(parts)}:normalize=0:duration=longest[v]",
                    "-map", "[v]", "-t", f"{a.duration:.3f}", "-c:a", "pcm_s16le", voice])
        ctx.stage(0.8, 1.0, "Mixing dubbed voice")
        res = _mix_voice(ctx, a.id, voice, 0.0, p.get("mode", "duck"))
        with session_scope() as db:
            nt = Transcript(owner_id=ctx.owner_id, asset_id=res["asset_id"], language=target, source="translated",
                            segments=[{"start": c["start"], "end": c["end"], "text": c["text"]} for c in cues])
            db.add(nt)
            db.flush()
            res["transcript_id"] = nt.id
        return res
    finally:
        cleanup_dir(tmp)


# ------------------------------------------------------------------------------------------ background
@register("background")
def background_job(ctx: JobContext) -> dict:
    p = ctx.params
    a = _asset(p["asset_id"], ctx.owner_id)
    bg = dict(p.get("background") or {"type": "color", "value": "0x0E1A2B"})
    if bg.get("type") in ("image", "video") and bg.get("asset_id"):
        bga = _asset(int(bg["asset_id"]), ctx.owner_id)
        bg["value"] = str(abs_path(bga.path))
    method = p.get("method", "ai")
    suffix = ".mov" if bg.get("type") == "transparent" else ".mp4"
    dst = new_file("derived", suffix, f"{Path(a.filename).stem}_bg")
    tmp = job_tmp_dir(ctx.job_id)
    try:
        if method == "chroma":
            background.chroma_key(abs_path(a.path), dst, a.duration, p.get("key_color", "0x00FF00"), float(p.get("similarity", 0.15)),
                                  float(p.get("blend", 0.06)), bg, ctx.progress, ctx.check_cancel)
        else:
            ctx.stage(0.0, 0.8, "AI person segmentation (rembg U²-Net)")
            mask = background.make_mask_video(abs_path(a.path), tmp / "mask.mp4", a.duration, a.fps, p.get("model", "u2net_human_seg"),
                                              int(p.get("mask_width", 320)), int(p.get("every_n", 2)), ctx.progress, ctx.check_cancel)
            ctx.stage(0.8, 1.0, "Compositing new background")
            background.composite(abs_path(a.path), mask, dst, a.duration, bg, int(p.get("feather", 3)), ctx.progress, ctx.check_cancel)
        return _register(ctx, dst, dst.name, "derived", parent_id=a.id, meta={"background": {"method": method, **{k: v for k, v in bg.items() if k != "value"}}})
    finally:
        cleanup_dir(tmp)


# ------------------------------------------------------------------------------------------ thumbnails
@register("thumbnail")
def thumbnail_job(ctx: JobContext) -> dict:
    p = ctx.params
    a = _asset(p["asset_id"], ctx.owner_id)
    candidates = []
    at = p.get("at")
    if a.kind == "video" and at is None:
        ctx.progress(0.1, "Scoring frames", force=True)
        candidates = thumbnails.score_frames(abs_path(a.path), a.duration, int(p.get("candidates", 24)))
        at = candidates[0]["time"] if candidates else a.duration * 0.1
    out = new_file("thumbs", ".jpg", "thumbnail")
    thumbnails.compose(abs_path(a.path), float(at or 0), out, p.get("title", ""), p.get("subtitle", ""), p.get("size", "youtube"),
                       p.get("style"), is_image=a.kind == "image")
    res = _register(ctx, out, f"Thumbnail {p.get('size', 'youtube')}.jpg", "thumbnail", parent_id=a.id, kind="image", ingest=False)
    res["frame_time"] = at
    res["candidates"] = candidates[:8]
    return res


# ------------------------------------------------------------------------------------------ social resizer
@register("social_resize")
def social_resize(ctx: JobContext) -> dict:
    p = ctx.params
    platforms = p.get("platforms") or ["youtube_shorts"]
    if p.get("project_id"):
        with session_scope() as db:
            proj = db.get(Project, int(p["project_id"]))
            if proj is None or proj.owner_id != ctx.owner_id:
                raise ValueError("Project not found")
            base_tl, name = dict(proj.timeline or {}), proj.name
    else:
        a = _asset(p["asset_id"], ctx.owner_id)
        base_tl = {"settings": {"width": a.width, "height": a.height, "fps": a.fps or 30},
                   "clips": [{"asset_id": a.id, "in": 0, "out": a.duration}], "audio_master": {"normalize": True}}
        name = Path(a.filename).stem
    focus_cache: dict[tuple, float] = {}
    outputs = []
    n = len(platforms)
    for i, key in enumerate(platforms):
        pf = presets.PLATFORMS.get(key)
        if not pf:
            raise ValueError(f"Unknown platform preset {key}")
        res = presets.RESOLUTIONS.get(p.get("resolution", "1080p"), 1080)
        W, H = presets.dims(pf["aspect"], res)
        tl = json.loads(json.dumps(base_tl))
        mode = p.get("fit", "smart")
        tl.setdefault("settings", {})["fit"] = "fill" if mode == "smart" else mode
        for c in tl.get("clips", []):
            ca = _asset(c["asset_id"], ctx.owner_id)
            if mode == "smart" and ca.kind == "video":
                k = (ca.id, round(float(c.get("in", 0)), 1), round(float(c.get("out") or ca.duration), 1))
                if k not in focus_cache:
                    focus_cache[k] = analysis.subject_focus_x(abs_path(ca.path), k[1], k[2], samples=8)
                c["focus_x"] = analysis.crop_focus_for_fill(ca.width, ca.height, W, H, focus_cache[k])
            c.pop("fit", None)
        if tl.get("subtitles") and tl["subtitles"].get("cues"):
            tl["subtitles"].setdefault("style", {})["position"] = pf["subtitle_pos"]
            tl["subtitles"]["style"].pop("size", None)
        if pf.get("max_duration") and p.get("enforce_limits", True):
            total = _tl_duration(tl)
            if total > pf["max_duration"]:
                raise ValueError(f"{pf['label']} allows at most {pf['max_duration']} s; this edit is {total:.0f} s. Trim it first.")
        span = (i / n, (i + 1) / n)
        out = render_project_timeline(ctx, tl, {"aspect": pf["aspect"], "resolution": p.get("resolution", "1080p"), "fps": pf["fps"],
                                                "container": pf["container"], "quality": p.get("quality", "high"), "platform": key},
                                      f"{name}_{key}", span=span)
        out["platform"] = key
        outputs.append(out)
    return {"outputs": outputs}


# ------------------------------------------------------------------------------------------ publishing
@register("publish")
def publish_job(ctx: JobContext) -> dict:
    from .publishers.platforms import PublishError, UploadRequest, get_platform
    pid = int(ctx.params["post_id"])
    with session_scope() as db:
        post = db.get(PublishPost, pid)
        if post is None or post.owner_id != ctx.owner_id:
            raise ValueError("Post not found")
        acc = db.get(SocialAccount, post.account_id)
        video = db.get(Asset, post.asset_id)
        thumb = db.get(Asset, post.thumbnail_asset_id) if post.thumbnail_asset_id else None
        post.status, post.attempts = "uploading", post.attempts + 1
        post.history = [*(post.history or []), {"at": utcnow().isoformat() + "Z", "event": "upload_started", "attempt": post.attempts}]
        platform, acc_ext, acc_id = acc.platform, acc.external_id, acc.id
        token, refresh, expires = decrypt_secret(acc.access_token_enc), decrypt_secret(acc.refresh_token_enc), acc.expires_at
        req = UploadRequest(video=abs_path(video.path), title=post.title, description=post.description,
                            tags=[t for t in post.hashtags.replace(",", " ").split() if t], privacy=post.privacy,
                            thumbnail=abs_path(thumb.path) if thumb else None,
                            publish_at=post.scheduled_at if (post.scheduled_at and platform in ("youtube", "facebook")
                                                             and post.scheduled_at > utcnow()) else None,
                            options=post.options or {})
    try:
        plat = get_platform(platform)
        if refresh and expires and expires <= utcnow():
            ts = plat.refresh(refresh)
            token = ts.access_token
            with session_scope() as db:
                acc = db.get(SocialAccount, acc_id)
                acc.access_token_enc, acc.expires_at = encrypt_secret(ts.access_token), ts.expires_at
        if platform in ("facebook", "instagram"):
            ext_id, url = plat.upload(token, req, ctx.progress, account_id=acc_ext)
        else:
            ext_id, url = plat.upload(token, req, ctx.progress)
    except Exception as e:
        retryable = getattr(e, "retryable", True)
        with session_scope() as db:
            post = db.get(PublishPost, pid)
            post.status, post.last_error = "failed", str(e)[:2000]
            post.history = [*(post.history or []), {"at": utcnow().isoformat() + "Z", "event": "failed", "error": str(e)[:500], "retryable": retryable}]
        raise
    with session_scope() as db:
        post = db.get(PublishPost, pid)
        post.status = "scheduled_on_platform" if req.publish_at else "published"
        post.external_id, post.external_url, post.last_error = ext_id, url, None
        post.history = [*(post.history or []), {"at": utcnow().isoformat() + "Z", "event": post.status, "external_id": ext_id, "url": url}]
    return {"post_id": pid, "external_id": ext_id, "url": url}


@register("backup")
def backup_job(ctx: JobContext) -> dict:
    from .maintenance import backup_database
    return {"backup": str(backup_database())}


def copy_original(src: Path, dst: Path) -> None:
    shutil.copy2(src, dst)
