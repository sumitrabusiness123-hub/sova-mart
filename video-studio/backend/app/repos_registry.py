"""Open-source repositories evaluated for the studio (shown in the GitHub Repository Manager page).

status:
  integrated     – used by a working feature in this app
  optional       – integrated, but only active when installed/configured (e.g. needs a key or GPU)
  evaluated      – reviewed; not integrated, with the reason
`python_pkg` / `binary` are checked live so the page shows what is really installed on this machine.
"""
from __future__ import annotations

REPOS: list[dict] = [
    {"name": "FFmpeg", "url": "https://github.com/FFmpeg/FFmpeg", "license": "LGPL-2.1+ (GPL-2+ with --enable-gpl builds)",
     "commercial": "Yes — invoke as a separate program (as this app does); GPL build obligations apply only if you redistribute FFmpeg binaries.",
     "used_for": ["Trimming, cutting, merging, speed, crop/rotate", "Transitions (xfade), colour grading (eq/curves)", "Stabilisation (vid.stab)",
                  "Chroma key, watermark, titles (drawtext + HarfBuzz)", "Noise reduction (afftdn/arnndn), loudness (loudnorm)",
                  "Silence & scene detection, encoding, hardware acceleration"],
     "status": "integrated", "binary": "ffmpeg", "module": "services/ffmpeg.py, services/render.py, services/audio.py"},
    {"name": "faster-whisper", "url": "https://github.com/SYSTRAN/faster-whisper", "license": "MIT", "commercial": "Yes",
     "used_for": ["Speech-to-text with word timestamps (Bengali, Hindi, English)", "Automatic subtitles", "Speech → English translation"],
     "status": "integrated", "python_pkg": "faster-whisper", "module": "services/transcription.py",
     "notes": "Model weights (OpenAI Whisper, MIT) download on first use. Bengali needs large-v3-turbo or larger for usable accuracy."},
    {"name": "PySceneDetect", "url": "https://github.com/Breakthrough/PySceneDetect", "license": "BSD-3-Clause", "commercial": "Yes",
     "used_for": ["Automatic scene detection", "Transition placement in AI auto-edit"], "status": "integrated",
     "python_pkg": "scenedetect", "module": "services/analysis.py"},
    {"name": "OpenCV", "url": "https://github.com/opencv/opencv", "license": "Apache-2.0", "commercial": "Yes",
     "used_for": ["Face-aware smart reframing for 9:16 / 1:1 / 4:5", "Best-frame thumbnail scoring"], "status": "integrated",
     "python_pkg": "opencv-python-headless", "module": "services/analysis.py, services/thumbnails.py"},
    {"name": "rembg", "url": "https://github.com/danielgatis/rembg", "license": "MIT (U²-Net model: Apache-2.0)", "commercial": "Yes",
     "used_for": ["AI background removal & replacement without a green screen"], "status": "integrated", "python_pkg": "rembg",
     "module": "services/background.py", "notes": "CPU speed ≈ 3–8 frames/s at 320 px mask width; install onnxruntime-gpu for GPU speed."},
    {"name": "Piper TTS", "url": "https://github.com/OHF-Voice/piper1-gpl", "license": "GPL-3.0 (engine); voices vary (bn_BD: CC BY-SA 4.0)",
     "commercial": "Yes, with GPL-3.0 obligations if you distribute the app. Check each voice's model card.",
     "used_for": ["Offline Bengali / Hindi / English voice-over & dubbing"], "status": "integrated", "python_pkg": "piper-tts",
     "module": "services/tts.py"},
    {"name": "edge-tts", "url": "https://github.com/rany2/edge-tts", "license": "LGPL-3.0 (library); uses Microsoft's online voice service",
     "commercial": "Library yes; the Microsoft service has its own terms — for production, consider Azure AI Speech with a paid key.",
     "used_for": ["Natural online Bengali (bn-IN), Hindi, Indian-English voices"], "status": "optional", "python_pkg": "edge-tts",
     "module": "services/tts.py"},
    {"name": "gTTS", "url": "https://github.com/pndurette/gTTS", "license": "MIT (uses Google Translate's TTS endpoint)",
     "commercial": "Library yes; endpoint is unofficial — fallback only.", "used_for": ["Fallback online TTS"], "status": "optional",
     "python_pkg": "gTTS", "module": "services/tts.py"},
    {"name": "Anthropic Python SDK (Claude)", "url": "https://github.com/anthropics/anthropic-sdk-python", "license": "MIT",
     "commercial": "Yes (API usage billed by Anthropic)", "used_for": ["Content writing (titles, captions, hashtags, scripts)",
                                                                       "Subtitle translation & proofreading"],
     "status": "optional", "python_pkg": "anthropic", "module": "services/llm.py, services/content.py",
     "notes": "Without ANTHROPIC_API_KEY the content writer uses built-in bn/hi/en templates."},
    {"name": "FastAPI", "url": "https://github.com/fastapi/fastapi", "license": "MIT", "commercial": "Yes", "used_for": ["Backend API"],
     "status": "integrated", "python_pkg": "fastapi", "module": "main.py"},
    {"name": "SQLAlchemy", "url": "https://github.com/sqlalchemy/sqlalchemy", "license": "MIT", "commercial": "Yes",
     "used_for": ["Database (SQLite default, PostgreSQL supported)"], "status": "integrated", "python_pkg": "sqlalchemy", "module": "db.py"},
    {"name": "React + Vite", "url": "https://github.com/facebook/react", "license": "MIT", "commercial": "Yes", "used_for": ["Web interface"],
     "status": "integrated", "module": "frontend/"},
    {"name": "lucide icons", "url": "https://github.com/lucide-icons/lucide", "license": "ISC", "commercial": "Yes",
     "used_for": ["Interface icons"], "status": "integrated", "module": "frontend/"},
    # ---- evaluated, not integrated
    {"name": "auto-editor", "url": "https://github.com/WyattBlue/auto-editor", "license": "Unlicense (public domain)", "commercial": "Yes",
     "used_for": ["Silence-based cutting"], "status": "evaluated",
     "notes": "Same technique implemented natively (silencedetect + word timestamps + retake removal) so cuts integrate with the timeline and edit plan."},
    {"name": "MoviePy", "url": "https://github.com/Zulko/moviepy", "license": "MIT", "commercial": "Yes", "used_for": ["Python video compositing"],
     "status": "evaluated", "notes": "Decodes frames into Python memory — too slow/RAM-heavy for 1–5 GB files; FFmpeg filter graphs used instead."},
    {"name": "Coqui TTS / XTTS", "url": "https://github.com/coqui-ai/TTS", "license": "MPL-2.0 code; XTTS-v2 weights under CPML (non-commercial)",
     "commercial": "No for XTTS weights", "used_for": ["Voice cloning"], "status": "evaluated",
     "notes": "Rejected: XTTS model licence forbids commercial use, and the project is no longer maintained."},
    {"name": "Demucs", "url": "https://github.com/facebookresearch/demucs", "license": "MIT", "commercial": "Yes",
     "used_for": ["Music/voice stem separation"], "status": "evaluated",
     "notes": "Large PyTorch dependency (~2 GB) for a niche feature; FFmpeg denoise + ducking cover the requested features. Can be added later."},
    {"name": "Real-ESRGAN", "url": "https://github.com/xinntao/Real-ESRGAN", "license": "BSD-3-Clause", "commercial": "Yes",
     "used_for": ["AI upscaling"], "status": "evaluated", "notes": "Needs a GPU to be practical (CPU ≈ seconds per frame). Not integrated."},
    {"name": "Remotion", "url": "https://github.com/remotion-dev/remotion", "license": "Remotion License (company licence needed for teams > 3)",
     "commercial": "Conditional", "used_for": ["Motion graphics"], "status": "evaluated",
     "notes": "Licence + Node/Chrome render stack; titles, lower thirds, zooms and end cards are done with FFmpeg instead."},
    {"name": "Stable Video Diffusion / generative video", "url": "https://github.com/Stability-AI/generative-models",
     "license": "Stability AI Community License (revenue limits)", "commercial": "Conditional", "used_for": ["AI video generation"],
     "status": "evaluated", "notes": "Requires a high-end GPU (≥16 GB VRAM) and licence review. Not integrated — see README 'Not included'."},
]


def with_installed_versions() -> list[dict]:
    import importlib.metadata as md
    import shutil
    out = []
    for r in REPOS:
        d = dict(r)
        if r.get("python_pkg"):
            try:
                d["installed_version"] = md.version(r["python_pkg"])
            except md.PackageNotFoundError:
                d["installed_version"] = None
        elif r.get("binary"):
            from .services.ffmpeg import ffmpeg_version
            d["installed_version"] = ffmpeg_version() if shutil.which(r["binary"]) else None
        out.append(d)
    return out
