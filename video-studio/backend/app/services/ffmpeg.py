"""Thin, safe wrapper around FFmpeg / FFprobe.

* Commands are always passed as argument lists (never through a shell).
* Progress is parsed from ``-progress pipe:1`` so long renders report
  percentage and ETA without loading media into Python memory.
* Hardware encoders (NVENC / QSV / VAAPI) are detected once by a tiny test
  encode and used when enabled; otherwise libx264 is used.
"""
from __future__ import annotations

import functools
import json
import logging
import os
import shutil
import subprocess
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable

log = logging.getLogger("vs.ffmpeg")

FFMPEG = os.environ.get("FFMPEG_BIN") or shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = os.environ.get("FFPROBE_BIN") or shutil.which("ffprobe") or "ffprobe"


class FFmpegError(RuntimeError):
    pass


@dataclass
class ProbeResult:
    duration: float = 0.0
    width: int = 0
    height: int = 0
    fps: float = 0.0
    vcodec: str = ""
    acodec: str = ""
    has_video: bool = False
    has_audio: bool = False
    rotation: int = 0
    sar: float = 1.0
    format_name: str = ""
    sample_rate: int = 0
    raw: dict = field(default_factory=dict)

    @property
    def display_size(self) -> tuple[int, int]:
        """Size as shown to the viewer: honours non-square pixels (SAR) and rotation metadata."""
        w, h = self.width, self.height
        if self.sar and abs(self.sar - 1.0) > 0.01:
            if self.sar > 1:
                w = int(round(w * self.sar / 2)) * 2
            else:
                h = int(round(h / self.sar / 2)) * 2
        if abs(self.rotation) in (90, 270):
            return h, w
        return w, h


def _fps(rate: str) -> float:
    try:
        n, d = rate.split("/")
        return round(float(n) / float(d), 3) if float(d) else 0.0
    except Exception:
        return 0.0


def probe(path: str | Path) -> ProbeResult:
    cmd = [FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if p.returncode != 0:
        raise FFmpegError(f"ffprobe failed: {p.stderr.strip()[:400]}")
    data = json.loads(p.stdout or "{}")
    r = ProbeResult(raw=data)
    fmt = data.get("format", {})
    r.format_name = fmt.get("format_name", "")
    r.duration = float(fmt.get("duration") or 0)
    for s in data.get("streams", []):
        if s.get("codec_type") == "video" and not r.has_video and s.get("disposition", {}).get("attached_pic", 0) == 0:
            r.has_video = True
            r.width, r.height = int(s.get("width", 0)), int(s.get("height", 0))
            r.fps = _fps(s.get("avg_frame_rate") or s.get("r_frame_rate") or "0/1") or _fps(s.get("r_frame_rate", "0/1"))
            r.vcodec = s.get("codec_name", "")
            sar = s.get("sample_aspect_ratio", "1:1")
            try:
                n, d = (float(x) for x in sar.split(":"))
                r.sar = n / d if n > 0 and d > 0 else 1.0
            except (ValueError, ZeroDivisionError):
                r.sar = 1.0
            rot = s.get("tags", {}).get("rotate")
            for sd in s.get("side_data_list", []) or []:
                if "rotation" in sd:
                    rot = sd["rotation"]
            r.rotation = int(float(rot)) if rot else 0
            if not r.duration:
                r.duration = float(s.get("duration") or 0)
        elif s.get("codec_type") == "audio" and not r.has_audio:
            r.has_audio = True
            r.acodec = s.get("codec_name", "")
            r.sample_rate = int(s.get("sample_rate", 0) or 0)
            if not r.duration:
                r.duration = float(s.get("duration") or 0)
    return r


ProgressCb = Callable[[float], None]


def run(args: Iterable[str], duration: float | None = None, on_progress: ProgressCb | None = None,
        cancel_check: Callable[[], None] | None = None, timeout: float | None = None) -> str:
    """Run ffmpeg with progress reporting. Returns stderr tail. Raises FFmpegError on failure."""
    cmd = [FFMPEG, "-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", *map(str, args)]
    log.debug("ffmpeg %s", " ".join(cmd))
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace")
    stderr_lines: list[str] = []

    def _drain():
        assert proc.stderr
        for line in proc.stderr:
            stderr_lines.append(line)
            if len(stderr_lines) > 400:
                del stderr_lines[:200]

    t = threading.Thread(target=_drain, daemon=True)
    t.start()
    try:
        assert proc.stdout
        for line in proc.stdout:
            if line.startswith("out_time_us=") or line.startswith("out_time_ms="):
                try:
                    us = int(line.split("=", 1)[1])
                except ValueError:
                    continue
                if duration and on_progress:
                    on_progress(min(1.0, (us / 1_000_000) / duration))
            elif line.startswith("progress=") and cancel_check:
                try:
                    cancel_check()
                except BaseException:
                    proc.kill()
                    raise
        proc.wait(timeout=timeout)
    except BaseException:
        if proc.poll() is None:
            proc.kill()
        raise
    finally:
        t.join(timeout=5)
    tail = "".join(stderr_lines[-40:])
    if proc.returncode != 0:
        raise FFmpegError(f"FFmpeg failed: {_key_error(stderr_lines)}\n{tail.strip()[-1500:]}")
    if on_progress:
        on_progress(1.0)
    return tail


def _key_error(lines: list[str]) -> str:
    """Pick the most informative stderr line so users see the cause first, not FFmpeg's version banner."""
    clean = [ln.strip() for ln in lines if ln.strip()]
    for ln in reversed(clean):
        low = ln.lower()
        if any(k in low for k in ("error", "invalid", "no such", "not found", "unable", "failed to", "does not")) \
                and "conversion failed" not in low and "reinitializing filters" not in low:
            return ln[:300]
    return clean[-1][:300] if clean else "unknown error"


def run_capture(args: Iterable[str], timeout: float | None = None) -> str:
    """Run ffmpeg and return stderr (used for analysis filters like silencedetect)."""
    cmd = [FFMPEG, "-hide_banner", "-nostdin", "-y", *map(str, args)]
    p = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=timeout)
    if p.returncode != 0:
        raise FFmpegError(f"FFmpeg failed: {_key_error(p.stderr.splitlines())}\n{p.stderr.strip()[-1500:]}")
    return p.stderr


# ------------------------------------------------------------------ encoders
_SW = {"h264": "libx264", "hevc": "libx265", "vp9": "libvpx-vp9"}


@functools.lru_cache(maxsize=1)
def available_hw_encoders() -> dict[str, str]:
    """Return {'h264': 'h264_nvenc', ...} for hardware encoders that actually work on this machine."""
    found: dict[str, str] = {}
    candidates = [("h264", "h264_nvenc", []), ("hevc", "hevc_nvenc", []),
                  ("h264", "h264_qsv", []), ("hevc", "hevc_qsv", []),
                  ("h264", "h264_amf", []), ("hevc", "hevc_amf", []),
                  ("h264", "h264_vaapi", ["-vaapi_device", "/dev/dri/renderD128", "-vf", "format=nv12,hwupload"]),
                  ("h264", "h264_videotoolbox", [])]
    for codec, enc, extra in candidates:
        if codec in found:
            continue
        pre = extra[:2] if enc.endswith("vaapi") else []
        post = extra[2:] if enc.endswith("vaapi") else []
        cmd = [FFMPEG, "-hide_banner", "-loglevel", "error", *pre, "-f", "lavfi", "-i", "color=black:s=256x144:d=0.2",
               *post, "-c:v", enc, "-f", "null", "-"]
        try:
            if subprocess.run(cmd, capture_output=True, timeout=20).returncode == 0:
                found[codec] = enc
        except Exception:
            pass
    return found


def video_encoder_args(codec: str = "h264", quality: str = "high", use_hw: bool = True, pix_fmt: str = "yuv420p") -> list[str]:
    crf = {"draft": 28, "standard": 23, "high": 20, "max": 17}.get(quality, 20)
    hw = available_hw_encoders().get(codec) if use_hw else None
    if hw and hw.endswith("nvenc"):
        return ["-c:v", hw, "-preset", "p5", "-rc", "vbr", "-cq", str(crf + 2), "-b:v", "0", "-pix_fmt", pix_fmt]
    if hw and hw.endswith("qsv"):
        return ["-c:v", hw, "-global_quality", str(crf + 2), "-pix_fmt", "nv12"]
    if hw and hw.endswith("amf"):
        return ["-c:v", hw, "-quality", "quality", "-rc", "cqp", "-qp_i", str(crf), "-qp_p", str(crf + 2)]
    if hw and hw.endswith("videotoolbox"):
        return ["-c:v", hw, "-q:v", "65", "-pix_fmt", pix_fmt]
    if codec == "vp9":
        return ["-c:v", "libvpx-vp9", "-crf", str(crf + 10), "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4", "-pix_fmt", pix_fmt]
    if codec == "mpeg4":
        return ["-c:v", "mpeg4", "-q:v", "3", "-pix_fmt", pix_fmt]
    preset = {"draft": "veryfast", "standard": "medium", "high": "medium", "max": "slow"}.get(quality, "medium")
    return ["-c:v", _SW.get(codec, "libx264"), "-preset", preset, "-crf", str(crf), "-pix_fmt", pix_fmt]


def intermediate_video_args() -> list[str]:
    """Fast, high-quality intermediate encode for render segments (always software for determinism)."""
    return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p"]


def ffmpeg_version() -> str:
    try:
        return subprocess.run([FFMPEG, "-version"], capture_output=True, text=True, timeout=10).stdout.splitlines()[0]
    except Exception as exc:  # pragma: no cover
        return f"unavailable: {exc}"


def has_filter(name: str) -> bool:
    return name in _filters()


@functools.lru_cache(maxsize=1)
def _filters() -> set[str]:
    try:
        out = subprocess.run([FFMPEG, "-hide_banner", "-filters"], capture_output=True, text=True, timeout=20).stdout
    except Exception:
        return set()
    names = set()
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 3 and len(parts[0]) == 3:
            names.add(parts[1])
    return names


# Converts non-square-pixel (anamorphic) video — common from phones — to square pixels without losing
# resolution, so every later crop/scale/fit works on the frame the viewer actually sees.
SQUARE_PIXELS = ("scale=w='if(gt(sar,1),trunc(iw*sar/2)*2,trunc(iw/2)*2)':"
                 "h='if(gt(sar,0)*lt(sar,1),trunc(ih/sar/2)*2,trunc(ih/2)*2)',setsar=1")


def escape_filter_path(path: str | Path) -> str:
    """Escape a filesystem path for use inside a filtergraph option (subtitles=, movie=...)."""
    p = str(Path(path).as_posix())
    return p.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'").replace(",", "\\,").replace("[", "\\[").replace("]", "\\]")


def escape_drawtext(text: str) -> str:
    return text.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%").replace(",", "\\,")
