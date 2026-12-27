"""Video analysis: silence detection (FFmpeg), scene detection (PySceneDetect, BSD-3),
audio energy and subject position (OpenCV face detection, Apache-2.0) for smart reframing."""
from __future__ import annotations

import logging
import re
import subprocess
from pathlib import Path

import numpy as np

from . import ffmpeg

log = logging.getLogger("vs.analysis")


def detect_silence(src: Path, noise_db: float = -35.0, min_silence: float = 0.5, duration: float | None = None) -> list[tuple[float, float]]:
    """Return list of (start, end) silent intervals using FFmpeg silencedetect (streamed, no RAM blow-up)."""
    err = ffmpeg.run_capture(["-i", src, "-vn", "-af", f"silencedetect=noise={noise_db}dB:d={min_silence}", "-f", "null", "-"], timeout=7200)
    out: list[tuple[float, float]] = []
    start = None
    for line in err.splitlines():
        if "silence_start:" in line:
            m = re.search(r"silence_start:\s*(-?[\d.]+)", line)
            start = max(0.0, float(m.group(1))) if m else None
        elif "silence_end:" in line and start is not None:
            m = re.search(r"silence_end:\s*([\d.]+)", line)
            if m:
                out.append((start, float(m.group(1))))
            start = None
    if start is not None and duration:
        out.append((start, duration))
    return out


def adaptive_noise_floor(src: Path) -> float:
    """Pick a silence threshold relative to the clip's loudness (quiet phone footage vs. loud studio audio)."""
    err = ffmpeg.run_capture(["-i", src, "-vn", "-af", "volumedetect", "-f", "null", "-"], timeout=7200)
    m = re.search(r"mean_volume:\s*(-?[\d.]+) dB", err)
    mean = float(m.group(1)) if m else -25.0
    return max(-50.0, min(-25.0, mean - 14.0))


def speech_ranges(silences: list[tuple[float, float]], duration: float) -> list[tuple[float, float]]:
    out, cur = [], 0.0
    for a, b in silences:
        if a > cur:
            out.append((cur, a))
        cur = max(cur, b)
    if cur < duration:
        out.append((cur, duration))
    return [(a, b) for a, b in out if b - a > 0.05]


def detect_scenes(src: Path, threshold: float = 27.0, min_scene_len_s: float = 1.0, downscale: int = 0) -> list[tuple[float, float]]:
    """PySceneDetect ContentDetector. Returns (start, end) seconds for each scene."""
    from scenedetect import ContentDetector, SceneManager, open_video
    video = open_video(str(src))
    fps = float(video.frame_rate or 30)
    sm = SceneManager()
    sm.add_detector(ContentDetector(threshold=threshold, min_scene_len=max(1, int(min_scene_len_s * fps))))
    if downscale:
        sm.downscale = downscale
    else:
        sm.auto_downscale = True
    sm.detect_scenes(video, show_progress=False)
    scenes = [(s.get_seconds(), e.get_seconds()) for s, e in sm.get_scene_list()]
    if not scenes:
        scenes = [(0.0, float(video.duration.get_seconds()))]
    return scenes


def audio_energy(src: Path, hop: float = 0.1) -> np.ndarray:
    """RMS energy per `hop` seconds from a streamed 8 kHz decode."""
    proc = subprocess.Popen([ffmpeg.FFMPEG, "-v", "error", "-i", str(src), "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                            stdout=subprocess.PIPE)
    assert proc.stdout
    n = int(8000 * hop)
    vals: list[float] = []
    buf = b""
    while True:
        chunk = proc.stdout.read(1 << 16)
        if not chunk:
            break
        buf += chunk
        k = (len(buf) // (n * 2)) * n * 2
        if k:
            arr = np.frombuffer(buf[:k], dtype=np.int16).astype(np.float32).reshape(-1, n) / 32768.0
            vals.extend(np.sqrt((arr ** 2).mean(axis=1)).tolist())
            buf = buf[k:]
    proc.wait()
    return np.array(vals, dtype=np.float32)


def subject_focus_x(src: Path, start: float = 0.0, end: float | None = None, samples: int = 12) -> float:
    """Median horizontal centre (0..1) of detected faces — used to keep the speaker in frame when
    reframing 16:9 footage to 9:16 / 1:1 / 4:5. Falls back to 0.5 when no face is found."""
    import cv2
    cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(str(src))
    if not cap.isOpened():
        return 0.5
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    total = cap.get(cv2.CAP_PROP_FRAME_COUNT) / fps if fps else 0
    end = end if end is not None else total
    xs: list[float] = []
    for t in np.linspace(start, max(start, end - 0.05), samples):
        cap.set(cv2.CAP_PROP_POS_MSEC, float(t) * 1000)
        ok, frame = cap.read()
        if not ok:
            continue
        h, w = frame.shape[:2]
        scale = 480 / max(w, 1)
        small = cv2.resize(frame, (480, int(h * scale)))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        faces = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(30, 30))
        if len(faces):
            x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
            xs.append((x + fw / 2) / 480)
    cap.release()
    if not xs:
        return 0.5
    return float(np.median(xs))


def crop_focus_for_fill(src_w: int, src_h: int, dst_w: int, dst_h: int, face_x: float) -> float:
    """Convert a face centre (0..1 of source width) into the crop-x fraction used by fit_filter('fill')."""
    scale = max(dst_w / max(src_w, 1), dst_h / max(src_h, 1))
    scaled_w = src_w * scale
    excess = scaled_w - dst_w
    if excess <= 1:
        return 0.5
    left = face_x * scaled_w - dst_w / 2
    return float(min(max(left / excess, 0.0), 1.0))
