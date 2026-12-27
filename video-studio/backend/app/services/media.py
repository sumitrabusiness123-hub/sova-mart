"""Proxy generation, thumbnails, filmstrips, waveform peaks and audio extraction."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np

from ..config import settings
from . import ffmpeg
from .storage import new_file, rel_path


def make_proxy(src: Path, duration: float, on_progress=None, cancel_check=None) -> Path:
    """Low-resolution H.264 proxy for smooth preview/scrubbing of large files (proxy editing)."""
    out = new_file("proxies", ".mp4", "proxy")
    h = settings.proxy_height
    ffmpeg.run(["-i", src, "-map", "0:v:0?", "-map", "0:a:0?",
                "-vf", f"{ffmpeg.SQUARE_PIXELS},scale=-2:'min({h},ih)':flags=bilinear,fps=30",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-g", "30", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "96k", "-ac", "2", "-movflags", "+faststart", out],
               duration=duration, on_progress=on_progress, cancel_check=cancel_check)
    return out


def make_thumbnail(src: Path, duration: float, at: float | None = None, width: int = 640) -> Path:
    out = new_file("thumbs", ".jpg", "thumb")
    t = at if at is not None else min(max(duration * 0.1, 0), max(duration - 0.1, 0))
    args = ["-ss", f"{t:.3f}", "-i", src, "-frames:v", "1", "-vf", f"{ffmpeg.SQUARE_PIXELS},scale={width}:-2", "-q:v", "3", out]
    try:
        ffmpeg.run_capture(args, timeout=120)
    except ffmpeg.FFmpegError:
        ffmpeg.run_capture(["-i", src, "-frames:v", "1", "-vf", f"{ffmpeg.SQUARE_PIXELS},scale={width}:-2", "-q:v", "3", out], timeout=120)
    return out


def image_thumbnail(src: Path, width: int = 640) -> Path:
    out = new_file("thumbs", ".jpg", "thumb")
    ffmpeg.run_capture(["-i", src, "-vf", f"scale={width}:-2", "-q:v", "3", "-frames:v", "1", out], timeout=60)
    return out


def filmstrip(src: Path, duration: float, count: int = 12, height: int = 60) -> Path:
    """One horizontal sprite image of `count` frames — used by the timeline workspace."""
    out = new_file("thumbs", ".jpg", "strip")
    count = max(1, min(count, 60))
    fps = count / max(duration, 0.1)
    ffmpeg.run_capture(["-i", src, "-vf", f"fps={fps:.5f},{ffmpeg.SQUARE_PIXELS},scale=-2:{height},tile={count}x1", "-frames:v", "1", "-q:v", "5", out],
                       timeout=600)
    return out


def waveform_peaks(src: Path, points: int = 1000) -> list[float]:
    """Peak envelope computed from a streamed 8 kHz mono decode (never loads the whole file at full rate)."""
    proc = subprocess.Popen([ffmpeg.FFMPEG, "-v", "error", "-i", str(src), "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                            stdout=subprocess.PIPE)
    assert proc.stdout
    blocks: list[float] = []
    block = 800  # 0.1 s
    buf = b""
    while True:
        chunk = proc.stdout.read(1 << 16)
        if not chunk:
            break
        buf += chunk
        n = (len(buf) // (block * 2)) * block * 2
        if n:
            arr = np.frombuffer(buf[:n], dtype=np.int16).reshape(-1, block)
            blocks.extend((np.abs(arr).max(axis=1) / 32768.0).tolist())
            buf = buf[n:]
    proc.wait()
    if not blocks:
        return []
    arr = np.array(blocks)
    if len(arr) > points:
        idx = np.linspace(0, len(arr), points + 1).astype(int)
        arr = np.array([arr[a:b].max() if b > a else 0 for a, b in zip(idx[:-1], idx[1:])])
    return [round(float(x), 3) for x in arr]


def extract_audio_pcm16k(src: Path, start: float = 0.0, duration: float | None = None) -> np.ndarray:
    """Decode a window of audio as 16 kHz mono float32 (used by Whisper, chunked for long files)."""
    args = [ffmpeg.FFMPEG, "-v", "error", "-ss", f"{start:.3f}"]
    if duration:
        args += ["-t", f"{duration:.3f}"]
    args += ["-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"]
    raw = subprocess.run(args, capture_output=True, timeout=3600).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def save_json(path: Path, data) -> str:
    path.write_text(json.dumps(data), encoding="utf-8")
    return rel_path(path)
