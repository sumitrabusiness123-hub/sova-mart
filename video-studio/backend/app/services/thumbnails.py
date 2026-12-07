"""Thumbnail maker: AI best-frame selection (sharpness + face + exposure scoring with OpenCV) and
styled title compositing via FFmpeg drawtext (HarfBuzz shaping → correct Bengali / Hindi rendering)."""
from __future__ import annotations

from pathlib import Path

import numpy as np

from . import ffmpeg
from .fonts import font_file_for

SIZES = {"youtube": (1280, 720), "square": (1080, 1080), "vertical": (1080, 1920), "facebook": (1200, 630), "portrait": (1080, 1350)}


def score_frames(src: Path, duration: float, count: int = 24) -> list[dict]:
    import cv2
    cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(str(src))
    out = []
    for t in np.linspace(duration * 0.04, duration * 0.96, count):
        cap.set(cv2.CAP_PROP_POS_MSEC, float(t) * 1000)
        ok, frame = cap.read()
        if not ok:
            continue
        small = cv2.resize(frame, (480, int(frame.shape[0] * 480 / frame.shape[1])))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        bright = float(gray.mean())
        contrast = float(gray.std())
        faces = cascade.detectMultiScale(gray, 1.1, 5, minSize=(30, 30))
        face_area = max((w * h for (_, _, w, h) in faces), default=0) / (gray.shape[0] * gray.shape[1])
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        sat = float(hsv[..., 1].mean())
        score = (min(sharp, 800) / 800) * 0.35 + (1 - abs(bright - 125) / 125) * 0.2 + min(contrast, 70) / 70 * 0.15 \
            + min(sat, 120) / 120 * 0.1 + (0.2 if len(faces) else 0) + min(face_area * 3, 0.15)
        out.append({"time": round(float(t), 2), "score": round(score, 4), "faces": int(len(faces)), "sharpness": round(sharp, 1)})
    cap.release()
    return sorted(out, key=lambda d: d["score"], reverse=True)


def compose(src: Path, at: float, out: Path, title: str = "", subtitle: str = "", size: str = "youtube",
            style: dict | None = None, is_image: bool = False) -> Path:
    style = style or {}
    W, H = SIZES.get(size, SIZES["youtube"])
    accent = style.get("accent", "0xFFD400")
    text_color = style.get("text_color", "white")
    vf = [ffmpeg.SQUARE_PIXELS, f"scale={W}:{H}:force_original_aspect_ratio=increase", f"crop={W}:{H}",
          "eq=contrast=1.12:saturation=1.25:brightness=0.02", "unsharp=5:5:0.8"]
    if title or subtitle:
        # darken lower part for legibility
        vf.append(f"drawbox=x=0:y={int(H * 0.55)}:w={W}:h={int(H * 0.45)}:color=black@0.45:t=fill")
    from .render import strip_emoji
    title, subtitle = strip_emoji(title), strip_emoji(subtitle)
    if title:
        font = font_file_for(title)
        fs = int(style.get("title_size") or (H * (0.11 if len(title) < 22 else 0.08)))
        vf.append(f"drawtext=fontfile='{ffmpeg.escape_filter_path(font)}':text='{ffmpeg.escape_drawtext(title)}':"
                  f"fontsize={fs}:fontcolor={text_color}:borderw={max(3, fs // 14)}:bordercolor=black:"
                  f"x=(w-tw)/2:y=h*0.62")
        vf.append(f"drawbox=x=(iw*0.3):y=ih*0.6:w=iw*0.4:h=6:color={accent}@1:t=fill")
    if subtitle:
        font = font_file_for(subtitle)
        fs2 = int(style.get("subtitle_size") or H * 0.055)
        vf.append(f"drawtext=fontfile='{ffmpeg.escape_filter_path(font)}':text='{ffmpeg.escape_drawtext(subtitle)}':"
                  f"fontsize={fs2}:fontcolor={accent}:borderw=3:bordercolor=black:x=(w-tw)/2:y=h*0.84")
    pre = [] if is_image else ["-ss", f"{max(0.0, at):.3f}"]
    ffmpeg.run_capture([*pre, "-i", src, "-frames:v", "1", "-vf", ",".join(vf), "-q:v", "2", out], timeout=120)
    return out
