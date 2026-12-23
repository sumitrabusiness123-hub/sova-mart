# Sova Studio — AI Video Editor & Social Publishing Platform

Sova Studio turns raw shop footage into polished, platform-ready videos. It is a self-hosted web app (FastAPI + React) that runs on Windows, Linux or macOS and does all heavy work with FFmpeg and open-source AI models on your own machine.

> Built for **Sova Mart** (gift & toy store, Dhupguri, West Bengal), with first-class **Bengali**, **Hindi** and **English** support.

## What it does

| Area | Features (all implemented and tested; see [Testing Report](docs/TESTING_REPORT.md)) |
|---|---|
| **Upload** | Drag & drop, multiple files, chunked + resumable uploads (tested design for 1–10 GB+), pause/resume, content validation, preview proxies, thumbnails, waveforms |
| **AI Auto Editor** | Silence & pause removal, filler-word and retake removal, scene detection, scored clip selection, target length, transitions at scene changes, jump-cut zooms, colour grade, AI opening hook, branded end card, music bed with ducking, burned subtitles, loudness normalisation. **AUTO** (renders) or **MANUAL** (plan → timeline) modes. Every removed range is listed with its reason. |
| **Professional Editor** | Trim, cut out ranges, remove detected scenes, split, merge (with transitions), speed / slow motion (optional motion-interpolated), crop, rotate, flip, zoom in/out/punch, fades, brightness/contrast/saturation/gamma, 8 colour looks, sharpen, vignette, stabilisation (vid.stab), logo watermark, text titles, compression |
| **Timeline** | Multi-clip projects, drag-to-reorder, split at playhead, per-clip in/out/speed/volume/colour/zoom/text/transition/green-screen, music track, logo, subtitle track, undo/redo, aspect & fps settings, export dialog |
| **Audio** | Noise removal (FFT denoise; RNNoise if a model is installed), voice enhancement EQ/de-ess/compression, echo/room reduction, two-pass loudness normalisation, AI voice-over (offline Piper: Bengali, Hindi, English; optional online voices), dubbing (translate → speak → fit to timing → mix), generated music beds |
| **Subtitles** | Whisper speech-to-text with word timestamps (Bengali/Hindi/English, auto-detect), editing, SRT/VTT import & export, timing shift/stretch, AI proofreading and translation (Claude), burned or sidecar subtitles, re-timing onto edited cuts |
| **Background** | AI person segmentation (rembg U²-Net — no green screen needed) → blur / colour / image / video / transparent backgrounds; classic green/blue chroma key with despill |
| **Content Writer** | YouTube titles & descriptions, Facebook / Instagram captions, Reels descriptions, scripts, hooks, ad copy, hashtags, SEO keywords, CTAs in bn/hi/en; all editable and saved as drafts (Claude when configured, built-in templates otherwise) |
| **Thumbnails** | AI best-frame selection (sharpness, exposure, faces), bold titles with correct Bengali/Hindi shaping, 5 sizes |
| **Social Resizer** | YouTube 16:9, Shorts/Reels/TikTok/WhatsApp 9:16, Feed 1:1 & 4:5 — face-tracking smart crop, subtitle repositioning, platform length checks |
| **Export** | MP4, MOV, AVI, MKV, WebM · 720p, 1080p, 2K, 4K · 24/25/30/50/60 fps · NVENC/QSV/AMF/VAAPI/VideoToolbox hardware encoding when available · progress, time remaining, cancel, retry, export history |
| **Publishing** | YouTube, Facebook Pages, Instagram professional accounts, TikTok via **official APIs + OAuth** · drafts, explicit confirmation, scheduling, status, failure tracking, retry, history. Tokens encrypted at rest. |
| **Platform** | Login, roles (admin/editor/viewer), rate-limited login, secure uploads, protected originals, persistent job queue that survives restarts, daily DB backups, temp cleanup, logs, GitHub repository manager with licences |

Not included (see [Implementation Report](docs/IMPLEMENTATION_REPORT.md) for reasons): generative AI video, AI upscaling, voice cloning.

## Quick start

**Windows** — see the step-by-step [Windows installation guide](docs/WINDOWS_INSTALL.md). Short version:

```bash
winget install Gyan.FFmpeg Python.Python.3.12 OpenJS.NodeJS.LTS Git.Git
```

```bash
git clone https://github.com/sumitrabusiness123-hub/sova-mart.git
```

Then double-click `video-studio\start.bat` and open http://localhost:8000. The first account you create becomes the administrator.

**Linux / macOS**

```bash
cd video-studio && ./start.sh
```

**Docker**

```bash
cd video-studio && cp backend/.env.example backend/.env && docker compose up -d --build
```

## Documentation

- [Implementation report](docs/IMPLEMENTATION_REPORT.md) — architecture, repositories evaluated, modules
- [Windows installation](docs/WINDOWS_INSTALL.md) · [Deployment](docs/DEPLOYMENT.md) · [Environment & database](docs/CONFIGURATION.md)
- [Social API setup (YouTube, Meta, TikTok, Claude)](docs/API_SETUP.md)
- [User manual](docs/USER_MANUAL.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Testing report](docs/TESTING_REPORT.md)

## Development

```bash
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
```

```bash
cd backend && .venv/bin/uvicorn app.main:app --reload
```

```bash
cd frontend && npm install && npm run dev
```

```bash
cd backend && .venv/bin/python -m pytest
```

The dev UI runs on http://localhost:5173 and proxies `/api` to the backend on port 8000. API docs: http://localhost:8000/docs.
