"""Background removal / replacement.

* Green/blue screen: FFmpeg ``chromakey`` + ``despill`` (fast, handled in render.py per clip and here for one-shot jobs).
* AI (no green screen): rembg (MIT, github.com/danielgatis/rembg) with the U²-Net human-segmentation ONNX model.

The AI path streams frames: FFmpeg decodes small frames to a pipe → rembg predicts a person mask →
masks are streamed into a low-res grayscale mask video → a final FFmpeg pass upsamples & feathers the
mask and composites the full-resolution original over the new background. Only one small frame is
in memory at a time, so long videos are fine (CPU speed ≈ 3–8 mask frames/s; GPU much faster).
"""
from __future__ import annotations

import logging
import subprocess
from pathlib import Path
from typing import Callable

import numpy as np

from . import ffmpeg

log = logging.getLogger("vs.bg")

_sessions: dict[str, object] = {}
MODELS = ["u2net_human_seg", "u2netp", "isnet-general-use", "u2net"]


def _session(model: str):
    from rembg import new_session
    if model not in _sessions:
        _sessions[model] = new_session(model)
    return _sessions[model]


def make_mask_video(src: Path, out: Path, duration: float, fps: float, model: str = "u2net_human_seg", mask_width: int = 320,
                    every_n: int = 2, on_progress: Callable[[float], None] | None = None,
                    cancel_check: Callable[[], None] | None = None) -> Path:
    from PIL import Image
    pr = ffmpeg.probe(src)
    w, h = pr.display_size
    mw = mask_width - mask_width % 2
    mh = int(round(h * mw / max(w, 1) / 2)) * 2
    sess = _session(model if model in MODELS else "u2net_human_seg")
    fps = fps or pr.fps or 30
    dec = subprocess.Popen([ffmpeg.FFMPEG, "-v", "error", "-i", str(src), "-vf", f"fps={fps},scale={mw}:{mh}",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen([ffmpeg.FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{mw}x{mh}",
                            "-r", str(fps), "-i", "-", "-vf", "tmix=frames=3:weights='1 2 1'",
                            "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p", str(out)],
                           stdin=subprocess.PIPE)
    assert dec.stdout and enc.stdin
    frame_bytes = mw * mh * 3
    total = max(1, int(duration * fps))
    i = 0
    last_mask: bytes | None = None
    try:
        while True:
            buf = dec.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            if i % max(1, every_n) == 0 or last_mask is None:
                img = Image.frombytes("RGB", (mw, mh), buf)
                mask = sess.predict(img)[0].convert("L").resize((mw, mh))  # type: ignore[attr-defined]
                last_mask = np.asarray(mask, dtype=np.uint8).tobytes()
            enc.stdin.write(last_mask)
            i += 1
            if i % 15 == 0:
                if on_progress:
                    on_progress(min(0.99, i / total))
                if cancel_check:
                    cancel_check()
    finally:
        enc.stdin.close()
        dec.stdout.close()
        dec.wait()
        enc.wait()
    if enc.returncode != 0:
        raise ffmpeg.FFmpegError("mask encoder failed")
    return out


def composite(src: Path, mask: Path, out: Path, duration: float, background: dict, feather: int = 3,
              on_progress=None, cancel_check=None) -> None:
    """background: {'type': 'color'|'image'|'video'|'blur'|'transparent', 'value': color or path}"""
    pr = ffmpeg.probe(src)
    W, H = pr.display_size
    W, H = W - W % 2, H - H % 2
    fps = pr.fps or 30
    inputs = ["-i", str(src), "-i", str(mask)]
    btype = background.get("type", "color")
    g = [f"[1:v]scale={W}:{H}:flags=bicubic,format=gray,gblur=sigma={feather},"
         "lut=y='clip((val-40)*1.4,0,255)'[m]",
         f"[0:v]scale={W}:{H},format=yuv444p[fg0]", "[fg0][m]alphamerge[fg]"]
    if btype == "transparent":
        g.append("[fg]format=yuva444p10le[v]")
        venc = ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"]
    else:
        if btype in ("image", "video"):
            if btype == "image":
                inputs += ["-loop", "1", "-framerate", str(fps), "-t", f"{duration:.3f}", "-i", str(background["value"])]
            else:
                inputs += ["-stream_loop", "-1", "-t", f"{duration:.3f}", "-i", str(background["value"])]
            g.append(f"[2:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={fps},format=yuv444p[bg]")
        elif btype == "blur":
            g.append(f"[0:v]scale={W}:{H},boxblur=luma_radius=30:luma_power=2,format=yuv444p[bg]")
        else:
            g.append(f"color=c={background.get('value', '0x101820')}:s={W}x{H}:r={fps}:d={duration:.3f},format=yuv444p[bg]")
        g.append("[bg][fg]overlay=0:0:shortest=1,format=yuv420p[v]")
        venc = ffmpeg.video_encoder_args("h264", "high")
    args = [*inputs, "-filter_complex", ";".join(g), "-map", "[v]", "-map", "0:a?", *venc, "-c:a", "aac", "-b:a", "192k",
            "-t", f"{duration:.3f}", out]
    ffmpeg.run(args, duration=duration, on_progress=on_progress, cancel_check=cancel_check)


def chroma_key(src: Path, out: Path, duration: float, key_color: str, similarity: float, blend: float, background: dict,
               on_progress=None, cancel_check=None) -> None:
    pr = ffmpeg.probe(src)
    W, H = pr.display_size
    W, H = W - W % 2, H - H % 2
    fps = pr.fps or 30
    inputs = ["-i", str(src)]
    spill = "blue" if key_color.lower() in ("0x0000ff", "blue", "#0000ff") else "green"
    g = [f"[0:v]scale={W}:{H},format=yuv444p,chromakey={key_color.replace('#', '0x')}:{similarity:.3f}:{blend:.3f},despill=type={spill}[fg]"]
    btype = background.get("type", "color")
    if btype == "image":
        inputs += ["-loop", "1", "-framerate", str(fps), "-t", f"{duration:.3f}", "-i", str(background["value"])]
        g.append(f"[1:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},format=yuv444p[bg]")
    elif btype == "video":
        inputs += ["-stream_loop", "-1", "-t", f"{duration:.3f}", "-i", str(background["value"])]
        g.append(f"[1:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={fps},format=yuv444p[bg]")
    else:
        g.append(f"color=c={background.get('value', 'black')}:s={W}x{H}:r={fps}:d={duration:.3f},format=yuv444p[bg]")
    g.append("[bg][fg]overlay=0:0:shortest=1,format=yuv420p[v]")
    ffmpeg.run([*inputs, "-filter_complex", ";".join(g), "-map", "[v]", "-map", "0:a?", *ffmpeg.video_encoder_args("h264", "high"),
                "-c:a", "aac", "-b:a", "192k", "-t", f"{duration:.3f}", out],
               duration=duration, on_progress=on_progress, cancel_check=cancel_check)
