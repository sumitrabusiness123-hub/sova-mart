"""Timeline render engine.

A project timeline (JSON) is rendered in three memory-efficient stages, each a
separate FFmpeg process that streams frames from disk:

1. **Segments** – every clip is trimmed, speed-changed, stabilised, cropped,
   rotated, colour-graded, chroma-keyed, zoomed, titled and conformed to the
   output size/fps as its own intermediate file.
2. **Join** – segments are joined with hard cuts or ``xfade``/``acrossfade``
   transitions (in batches so huge timelines never open dozens of decoders).
3. **Master** – background music (looped, faded, ducked under speech with
   ``sidechaincompress``), watermark/logo, global titles, burned subtitles and
   loudness normalisation are applied and the final export codec is written.

Originals are only ever read.
"""
from __future__ import annotations

import logging
import math
import re
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from sqlalchemy.orm import Session

from ..config import settings
from ..models import Asset
from . import ffmpeg
from .fonts import font_file_for
from .storage import abs_path

log = logging.getLogger("vs.render")

TRANSITIONS = ["fade", "dissolve", "fadeblack", "fadewhite", "wipeleft", "wiperight", "wipeup", "wipedown",
               "slideleft", "slideright", "slideup", "slidedown", "circleopen", "circleclose", "radial",
               "smoothleft", "smoothright", "zoomin", "pixelize", "hblur", "distance", "squeezeh"]

COLOR_PRESETS: dict[str, str] = {
    "none": "",
    "cinematic": "curves=r='0/0.04 0.5/0.48 1/0.96':g='0/0.02 0.5/0.5 1/0.98':b='0/0.08 0.5/0.52 1/0.92',eq=contrast=1.08:saturation=0.9",
    "warm": "colortemperature=temperature=5200,eq=saturation=1.08",
    "cool": "colortemperature=temperature=8000",
    "vivid": "eq=saturation=1.35:contrast=1.05",
    "bw": "hue=s=0,eq=contrast=1.1",
    "vintage": "curves=preset=vintage,eq=saturation=0.85",
    "teal_orange": "colorbalance=rs=0.08:gs=-0.02:bs=-0.1:rh=0.06:bh=-0.06,eq=saturation=1.1",
    "fade_film": "curves=all='0/0.08 1/0.94',eq=saturation=0.9",
}

ProgressCb = Callable[[float, str], None]


@dataclass
class OutputSpec:
    width: int = 1920
    height: int = 1080
    fps: float = 30.0
    container: str = "mp4"       # mp4 | mov | mkv | webm | avi
    quality: str = "high"        # draft | standard | high | max
    use_hw: bool = True
    audio_bitrate: str = "192k"


CONTAINERS: dict[str, dict[str, Any]] = {
    "mp4": {"vcodec": "h264", "acodec": ["-c:a", "aac", "-b:a", "{ab}"], "extra": ["-movflags", "+faststart"]},
    "mov": {"vcodec": "h264", "acodec": ["-c:a", "aac", "-b:a", "{ab}"], "extra": ["-movflags", "+faststart"]},
    "mkv": {"vcodec": "h264", "acodec": ["-c:a", "aac", "-b:a", "{ab}"], "extra": []},
    "webm": {"vcodec": "vp9", "acodec": ["-c:a", "libopus", "-b:a", "{ab}"], "extra": []},
    "avi": {"vcodec": "mpeg4", "acodec": ["-c:a", "libmp3lame", "-b:a", "{ab}"], "extra": []},
}


# --------------------------------------------------------------------------- helpers
def clip_duration(clip: dict, asset: Asset) -> float:
    if asset.kind == "image":
        return max(0.2, float(clip.get("image_duration", 3.0)))
    tin = max(0.0, float(clip.get("in", 0.0)))
    tout = float(clip.get("out") or asset.duration)
    tout = min(tout, asset.duration) if asset.duration else tout
    speed = max(0.1, min(10.0, float(clip.get("speed", 1.0))))
    return max(0.05, (tout - tin) / speed)


def atempo_chain(speed: float) -> list[str]:
    """atempo accepts 0.5–2.0 (more in newer builds); chain filters for larger factors."""
    parts = []
    s = speed
    while s > 2.0:
        parts.append("atempo=2.0")
        s /= 2.0
    while s < 0.5:
        parts.append("atempo=0.5")
        s /= 0.5
    parts.append(f"atempo={s:.5f}")
    return parts


def fit_filter(mode: str, W: int, H: int, label_in: str, label_out: str, focus_x: float = 0.5) -> str:
    """Conform an arbitrary frame to W x H. mode: fit (letterbox) | fill (cover/crop) | blur (blurred fill) | smart."""
    if mode in ("fill", "smart"):
        fx = min(max(focus_x, 0.0), 1.0)
        return (f"[{label_in}]scale={W}:{H}:force_original_aspect_ratio=increase:flags=bicubic,"
                f"crop={W}:{H}:x='(iw-{W})*{fx:.4f}':y='(ih-{H})/2',setsar=1[{label_out}]")
    if mode == "blur":
        return (f"[{label_in}]split=2[bgsrc_{label_out}][fgsrc_{label_out}];"
                f"[bgsrc_{label_out}]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
                f"boxblur=luma_radius=40:luma_power=2,eq=brightness=-0.06[bg_{label_out}];"
                f"[fgsrc_{label_out}]scale={W}:{H}:force_original_aspect_ratio=decrease:flags=bicubic[fg_{label_out}];"
                f"[bg_{label_out}][fg_{label_out}]overlay=(W-w)/2:(H-h)/2,setsar=1[{label_out}]")
    return (f"[{label_in}]scale={W}:{H}:force_original_aspect_ratio=decrease:flags=bicubic,"
            f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[{label_out}]")


_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]")


def strip_emoji(text: str) -> str:
    """drawtext cannot render colour emoji (they show as boxes), so remove them from burned-in text."""
    return re.sub(r"\s{2,}", " ", _EMOJI.sub("", text)).strip()


def drawtext_filter(t: dict, W: int, H: int) -> str:
    text = ffmpeg.escape_drawtext(strip_emoji(str(t.get("text", ""))))
    size = int(t.get("size") or max(24, H // 16))
    plain = strip_emoji(str(t.get("text", "")))
    size = max(18, min(size, int(W * 1.75 / max(1, len(plain)))))  # keep long titles inside the frame
    color = t.get("color", "white")
    pos = t.get("position", "center")
    y = {"top": f"{int(H * 0.08)}", "bottom": f"h-th-{int(H * 0.1)}", "lower_third": f"h-th-{int(H * 0.2)}"}.get(pos, "(h-th)/2")
    x = "(w-tw)/2"
    font = font_file_for(str(t.get("text", "")), bold=bool(t.get("bold", True)))
    parts = [f"fontfile='{ffmpeg.escape_filter_path(font)}'", f"text='{text}'", f"fontsize={size}", f"fontcolor={color}",
             f"x={x}", f"y={y}", "borderw=2", "bordercolor=black@0.6"]
    if t.get("box", False):
        parts += ["box=1", f"boxcolor={t.get('box_color', 'black@0.55')}", f"boxborderw={max(8, size // 3)}"]
    start, end = float(t.get("start", 0)), t.get("end")
    if end is not None:
        parts.append(f"enable='between(t,{start:.3f},{float(end):.3f})'")
        # gentle fade in/out of the text
        fd = min(0.4, max(0.0, (float(end) - start) / 4))
        if fd > 0:
            parts.append(f"alpha='if(lt(t,{start + fd:.3f}),(t-{start:.3f})/{fd:.3f},if(gt(t,{float(end) - fd:.3f}),({float(end):.3f}-t)/{fd:.3f},1))'")
    return "drawtext=" + ":".join(parts)


# --------------------------------------------------------------------------- stage 1: segments
def render_segment(db: Session, clip: dict, spec: OutputSpec, out: Path, tmp: Path, fit_mode: str = "fit",
                   on_progress: Callable[[float], None] | None = None, cancel_check=None) -> float:
    asset = db.get(Asset, int(clip["asset_id"]))
    if asset is None:
        raise ValueError(f"Clip references missing asset {clip.get('asset_id')}")
    src = abs_path(asset.path)
    W, H, fps = spec.width, spec.height, spec.fps
    dur = clip_duration(clip, asset)
    speed = max(0.1, min(10.0, float(clip.get("speed", 1.0))))
    tin = max(0.0, float(clip.get("in", 0.0)))
    src_len = dur * speed

    inputs: list[str] = []
    if asset.kind == "image":
        inputs += ["-loop", "1", "-framerate", str(fps), "-t", f"{dur:.3f}", "-i", str(src)]
    else:
        inputs += ["-ss", f"{tin:.3f}", "-t", f"{src_len:.3f}", "-i", str(src)]

    vf: list[str] = []
    # stabilisation (two-pass vid.stab) on exactly the trimmed range
    if clip.get("stabilize") and asset.kind == "video" and ffmpeg.has_filter("vidstabdetect"):
        trf = tmp / f"{out.stem}.trf"
        ffmpeg.run(["-ss", f"{tin:.3f}", "-t", f"{src_len:.3f}", "-i", src, "-vf",
                    f"vidstabdetect=shakiness=6:accuracy=12:result='{ffmpeg.escape_filter_path(trf)}'", "-f", "null", "-"],
                   cancel_check=cancel_check)
        vf.append(f"vidstabtransform=input='{ffmpeg.escape_filter_path(trf)}':smoothing=20:zoom=2:optzoom=1,unsharp=5:5:0.6:3:3:0.3")
    vf.append(ffmpeg.SQUARE_PIXELS)
    crop = clip.get("crop")
    if crop and any(float(crop.get(k, d)) != d for k, d in (("x", 0), ("y", 0), ("w", 1), ("h", 1))):
        cx, cy, cw, ch = (float(crop.get(k, d)) for k, d in (("x", 0), ("y", 0), ("w", 1), ("h", 1)))
        vf.append(f"crop=trunc(iw*{cw:.4f}/2)*2:trunc(ih*{ch:.4f}/2)*2:iw*{cx:.4f}:ih*{cy:.4f}")
    rot = int(clip.get("rotate", 0)) % 360
    vf += {90: ["transpose=1"], 180: ["transpose=1,transpose=1"], 270: ["transpose=2"]}.get(rot, [])
    if clip.get("flip_h"):
        vf.append("hflip")
    if clip.get("flip_v"):
        vf.append("vflip")
    color = clip.get("color") or {}
    b, c, s, g = (float(color.get(k, d)) for k, d in (("brightness", 0), ("contrast", 1), ("saturation", 1), ("gamma", 1)))
    if (b, c, s, g) != (0, 1, 1, 1):
        vf.append(f"eq=brightness={b:.3f}:contrast={c:.3f}:saturation={s:.3f}:gamma={g:.3f}")
    preset = COLOR_PRESETS.get(color.get("preset", "none") or "none", "")
    if preset:
        vf.append(preset)
    if color.get("sharpen"):
        vf.append("unsharp=5:5:0.8:3:3:0.0")
    if color.get("vignette"):
        vf.append("vignette=PI/5")
    if speed != 1.0:
        if speed < 1.0 and clip.get("smooth_slowmo"):
            vf.append(f"setpts=PTS/{speed:.5f},minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1")
        else:
            vf.append(f"setpts=PTS/{speed:.5f}")

    chroma = clip.get("chroma")
    graph: list[str] = []
    vin = "0:v"
    pre = ",".join(vf) if vf else "null"
    graph.append(f"[{vin}]{pre},format=yuv444p[pre]")
    extra_inputs = 1
    if chroma and asset.kind == "video":
        key = chroma.get("color", "0x00FF00")
        sim, blend = float(chroma.get("similarity", 0.15)), float(chroma.get("blend", 0.06))
        graph.append(f"[pre]chromakey={key}:{sim:.3f}:{blend:.3f},despill=type={'blue' if key.lower() in ('0x0000ff', 'blue') else 'green'}[keyed]")
        bg_id = chroma.get("background_asset_id")
        if bg_id:
            bg = db.get(Asset, int(bg_id))
            if bg is None:
                raise ValueError("Background asset not found")
            if bg.kind == "image":
                inputs += ["-loop", "1", "-framerate", str(fps), "-t", f"{dur:.3f}", "-i", str(abs_path(bg.path))]
            else:
                inputs += ["-stream_loop", "-1", "-t", f"{dur:.3f}", "-i", str(abs_path(bg.path))]
            graph.append(f"[{extra_inputs}:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={fps},setsar=1[bgk]")
            extra_inputs += 1
        else:
            graph.append(f"color=c={chroma.get('background_color', 'black')}:s={W}x{H}:r={fps}:d={dur:.3f}[bgk]")
        graph.append(f"[keyed]scale={W}:{H}:force_original_aspect_ratio=decrease[fgk];[bgk][fgk]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[fitted0]")
    else:
        graph.append(fit_filter(fit_mode, W, H, "pre", "fitted0", float(clip.get("focus_x", 0.5))))

    post: list[str] = [f"fps={fps}"]
    zoom = clip.get("zoom") or {}
    ztype, zamt = zoom.get("type", "none"), max(1.0, min(2.5, float(zoom.get("amount", 1.15))))
    if ztype == "punch":
        post.append(f"scale=trunc({W}*{zamt:.4f}/2)*2:-2,crop={W}:{H}")
    elif ztype in ("in", "out"):
        expr = f"(1+{zamt - 1:.4f}*t/{dur:.3f})" if ztype == "in" else f"({zamt:.4f}-{zamt - 1:.4f}*t/{dur:.3f})"
        post.append(f"scale=w='trunc({W}*{expr}/2)*2':h=-2:eval=frame,crop={W}:{H}")
    for t in clip.get("text", []) or []:
        post.append(drawtext_filter(t, W, H))
    fi, fo = float(clip.get("fade_in", 0)), float(clip.get("fade_out", 0))
    if fi > 0:
        post.append(f"fade=t=in:st=0:d={fi:.3f}")
    if fo > 0:
        post.append(f"fade=t=out:st={max(0, dur - fo):.3f}:d={fo:.3f}")
    post += ["setsar=1", "format=yuv420p"]
    graph.append(f"[fitted0]{','.join(post)}[vout]")

    # audio
    vol = 0.0 if clip.get("mute") else float(clip.get("volume", 1.0))
    if asset.has_audio and asset.kind == "video" and vol > 0:
        af = [f"volume={vol:.3f}"]
        if speed != 1.0:
            af += atempo_chain(speed)
        if fi > 0:
            af.append(f"afade=t=in:st=0:d={fi:.3f}")
        if fo > 0:
            af.append(f"afade=t=out:st={max(0, dur - fo):.3f}:d={fo:.3f}")
        af += ["aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo", f"apad=whole_dur={dur:.3f}", f"atrim=0:{dur:.3f}"]
        graph.append(f"[0:a]{','.join(af)}[aout]")
    else:
        graph.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{dur:.3f}[aout]")

    ffmpeg.run([*inputs, "-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
                "-t", f"{dur:.3f}", *ffmpeg.intermediate_video_args(), "-r", str(fps),
                "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", out],
               duration=dur, on_progress=on_progress, cancel_check=cancel_check)
    return dur


# --------------------------------------------------------------------------- stage 2: join
def _join_direct(items: list[tuple[Path, float]], transitions: list[dict | None], out: Path, fps: float,
                 on_progress=None, cancel_check=None) -> float:
    if len(items) == 1:
        ffmpeg.run(["-i", items[0][0], "-c", "copy", out])
        return items[0][1]
    args: list[str] = []
    for p, _ in items:
        args += ["-i", str(p)]
    graph: list[str] = []
    # normalise timebases/timestamps so concat and xfade inputs always match
    for i in range(len(items)):
        graph.append(f"[{i}:v]setpts=PTS-STARTPTS,fps={fps},settb=AVTB,format=yuv420p[nv{i}]")
        graph.append(f"[{i}:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[na{i}]")
    cur_v, cur_a, acc = "nv0", "na0", items[0][1]
    for i in range(1, len(items)):
        tr = transitions[i - 1]
        nv, na = f"nv{i}", f"na{i}"
        ov, oa = f"v{i}", f"a{i}"
        d = float(tr.get("duration", 0.5)) if tr else 0.0
        d = min(d, acc * 0.9, items[i][1] * 0.9)
        if tr and tr.get("type", "none") != "none" and d >= 0.05:
            ttype = tr["type"] if tr["type"] in TRANSITIONS else "fade"
            graph.append(f"[{cur_v}][{nv}]xfade=transition={ttype}:duration={d:.3f}:offset={acc - d:.3f}[{ov}]")
            graph.append(f"[{cur_a}][{na}]acrossfade=d={d:.3f}:c1=tri:c2=tri[{oa}]")
            acc = acc + items[i][1] - d
        else:
            graph.append(f"[{cur_v}][{cur_a}][{nv}][{na}]concat=n=2:v=1:a=1[{ov}][{oa}]")
            acc += items[i][1]
        cur_v, cur_a = ov, oa
    ffmpeg.run([*args, "-filter_complex", ";".join(graph), "-map", f"[{cur_v}]", "-map", f"[{cur_a}]",
                *ffmpeg.intermediate_video_args(), "-r", str(fps), "-c:a", "pcm_s16le", "-ar", "48000", out],
               duration=acc, on_progress=on_progress, cancel_check=cancel_check)
    return acc


def join_segments(items: list[tuple[Path, float]], transitions: list[dict | None], out: Path, tmp: Path, fps: float,
                  batch: int = 10, on_progress=None, cancel_check=None) -> float:
    """Join with transitions, batching to bound the number of simultaneously open decoders."""
    if len(items) <= batch:
        return _join_direct(items, transitions, out, fps, on_progress, cancel_check)
    groups: list[tuple[Path, float]] = []
    group_trans: list[dict | None] = []
    n_batches = math.ceil(len(items) / batch)
    for b in range(n_batches):
        lo, hi = b * batch, min(len(items), (b + 1) * batch)
        gout = tmp / f"{out.stem}_n{len(items)}_b{b}_{uuid.uuid4().hex[:6]}.mkv"
        d = _join_direct(items[lo:hi], transitions[lo:hi - 1], gout, fps, None, cancel_check)
        groups.append((gout, d))
        if hi < len(items):
            group_trans.append(transitions[hi - 1])
        if on_progress:
            on_progress((b + 1) / (n_batches + 1))
    return join_segments(groups, group_trans, out, tmp, fps, batch, None, cancel_check)


# --------------------------------------------------------------------------- stage 3: master
def master(db: Session, timeline: dict, joined: Path, duration: float, spec: OutputSpec, out: Path,
           subtitle_file: Path | None, on_progress=None, cancel_check=None) -> None:
    W, H = spec.width, spec.height
    inputs: list[str] = ["-i", str(joined)]
    graph: list[str] = []
    v, a = "0:v", "0:a"
    idx = 1

    overlays = timeline.get("overlays") or {}
    for i, t in enumerate(overlays.get("texts", []) or []):
        graph.append(f"[{v}]{drawtext_filter(t, W, H)}[vt{i}]")
        v = f"vt{i}"
    if subtitle_file is not None:
        fonts_dir = settings.dir("fonts")
        graph.append(f"[{v}]subtitles=filename='{ffmpeg.escape_filter_path(subtitle_file)}':fontsdir='{ffmpeg.escape_filter_path(fonts_dir)}'[vs]")
        v = "vs"
    wm = overlays.get("watermark")
    if wm and wm.get("asset_id"):
        wa = db.get(Asset, int(wm["asset_id"]))
        if wa is None:
            raise ValueError("Watermark asset not found")
        inputs += ["-loop", "1", "-i", str(abs_path(wa.path))]
        scale = float(wm.get("scale", 0.12))
        op = float(wm.get("opacity", 0.85))
        m = int(wm.get("margin", max(12, W // 60)))
        pos = {"top-left": f"{m}:{m}", "top-right": f"W-w-{m}:{m}", "bottom-left": f"{m}:H-h-{m}",
               "bottom-right": f"W-w-{m}:H-h-{m}", "center": "(W-w)/2:(H-h)/2"}.get(wm.get("position", "top-right"), f"W-w-{m}:{m}")
        graph.append(f"[{idx}:v]scale={int(W * scale)}:-1,format=rgba,colorchannelmixer=aa={op:.2f}[wm]")
        graph.append(f"[{v}][wm]overlay={pos}:shortest=1:format=auto[vw]")
        v = "vw"
        idx += 1

    # audio: master processing of the dialogue track
    am = timeline.get("audio_master") or {}
    a_chain = []
    if am.get("denoise"):
        a_chain.append("highpass=f=80,afftdn=nr=12:nf=-40")
    if a_chain:
        graph.append(f"[{a}]{','.join(a_chain)}[adn]")
        a = "adn"

    music = [m for m in (timeline.get("audio") or []) if m.get("asset_id")]
    if music:
        graph.append(f"[{a}]asplit=2[voice][sc]")
        mix_inputs = ["[voice]"]
        sc_used = False
        for j, m in enumerate(music):
            ma = db.get(Asset, int(m["asset_id"]))
            if ma is None or not ma.has_audio:
                continue
            start = max(0.0, float(m.get("start", 0)))
            length = max(0.1, duration - start)
            if m.get("loop", True):
                inputs += ["-stream_loop", "-1"]
            inputs += ["-ss", f"{float(m.get('in', 0)):.3f}", "-i", str(abs_path(ma.path))]
            vol = float(m.get("volume", 0.25))
            fi, fo = float(m.get("fade_in", 1.0)), float(m.get("fade_out", 2.0))
            chain = [f"atrim=0:{length:.3f}", "asetpts=PTS-STARTPTS", f"volume={vol:.3f}",
                     "aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo"]
            if fi > 0:
                chain.append(f"afade=t=in:st=0:d={fi:.3f}")
            if fo > 0:
                chain.append(f"afade=t=out:st={max(0, length - fo):.3f}:d={fo:.3f}")
            if start > 0:
                ms = int(start * 1000)
                chain.append(f"adelay={ms}|{ms}")
            graph.append(f"[{idx}:a]{','.join(chain)}[m{j}]")
            label = f"m{j}"
            if m.get("duck", True) and not sc_used:
                graph.append(f"[{label}][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400:makeup=1[md{j}]")
                label = f"md{j}"
                sc_used = True
            mix_inputs.append(f"[{label}]")
            idx += 1
        if not sc_used:
            graph.append("[sc]anullsink")
        graph.append(f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=first:dropout_transition=0:normalize=0[amix]")
        a = "amix"
    if am.get("normalize", True):
        graph.append(f"[{a}]loudnorm=I=-14:TP=-1.5:LRA=11[anorm]")
        a = "anorm"
    graph.append(f"[{a}]aresample=48000[afinal]")

    cont = CONTAINERS.get(spec.container, CONTAINERS["mp4"])
    venc = ffmpeg.video_encoder_args(cont["vcodec"], spec.quality, spec.use_hw)
    aenc = [x.replace("{ab}", spec.audio_bitrate) for x in cont["acodec"]]
    vmap = f"[{v}]" if v != "0:v" else "0:v"
    if v == "0:v":
        graph.append("[0:v]null[vfinal]")
        vmap = "[vfinal]"
    ffmpeg.run([*inputs, "-filter_complex", ";".join(graph), "-map", vmap, "-map", "[afinal]",
                *venc, "-r", str(spec.fps), *aenc, "-ar", "48000", *cont["extra"], "-t", f"{duration:.3f}", out],
               duration=duration, on_progress=on_progress, cancel_check=cancel_check)


# --------------------------------------------------------------------------- orchestrator
def render_timeline(db: Session, timeline: dict, spec: OutputSpec, out: Path, tmp: Path,
                    subtitle_file: Path | None = None, progress: ProgressCb | None = None, cancel_check=None) -> float:
    clips = [c for c in (timeline.get("clips") or []) if c.get("asset_id")]
    if not clips:
        raise ValueError("Timeline has no clips")
    fit_mode = (timeline.get("settings") or {}).get("fit", "fit")
    n = len(clips)
    segs: list[tuple[Path, float]] = []

    def p(frac: float, msg: str):
        if progress:
            progress(frac, msg)

    for i, clip in enumerate(clips):
        seg = tmp / f"seg_{i:04d}.mkv"
        base, span = 0.70 * i / n, 0.70 / n
        d = render_segment(db, clip, spec, seg, tmp, clip.get("fit", fit_mode),
                           on_progress=lambda f, b=base, s=span, i=i: p(b + s * f, f"Rendering clip {i + 1}/{n}"),
                           cancel_check=cancel_check)
        segs.append((seg, d))
    transitions = [clips[i].get("transition") for i in range(n - 1)]
    joined = tmp / "joined.mkv"
    total = join_segments(segs, transitions, joined, tmp, spec.fps,
                          on_progress=lambda f: p(0.70 + 0.10 * f, "Joining clips & transitions"), cancel_check=cancel_check)
    master(db, timeline, joined, total, spec, out, subtitle_file,
           on_progress=lambda f: p(0.80 + 0.20 * f, "Final mastering & encoding"), cancel_check=cancel_check)
    return total


def timeline_duration(db: Session, timeline: dict) -> float:
    clips = [c for c in (timeline.get("clips") or []) if c.get("asset_id")]
    total = 0.0
    for i, c in enumerate(clips):
        a = db.get(Asset, int(c["asset_id"]))
        if a is None:
            continue
        total += clip_duration(c, a)
        if i < len(clips) - 1 and c.get("transition") and c["transition"].get("type", "none") != "none":
            total -= float(c["transition"].get("duration", 0.5))
    return max(0.0, total)
