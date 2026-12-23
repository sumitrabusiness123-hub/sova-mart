# Implementation Report

## 1. Existing project (before this work)

`sumitrabusiness123-hub/sova-mart` contained only a `README.md` describing Sova Mart, an online gift and toy store in Dhupguri, West Bengal. There was no application code, so nothing existing was overwritten. The studio lives in its own folder, `video-studio/`, and the root README was only extended with a link.

## 2. Development environment checked

| Item | Found | Used for |
|---|---|---|
| FFmpeg 6.1 (GPL build) | libx264/x265, libvpx-vp9, libopus, libass, HarfBuzz, vid.stab, arnndn, afftdn, loudnorm, xfade, chromakey, NVENC/QSV/VAAPI encoders | All media processing |
| Python 3.13 | — | Backend |
| Node 22 | — | Frontend build |
| 4 CPU cores, 15 GB RAM, no GPU | — | Everything runs on CPU; GPU is used automatically when present |

## 3. Repositories evaluated

Licences were checked from each project's licence file and model cards. The same list is shown in the app's **GitHub Repository Manager** page, with the installed version detected live.

| Repository | Licence | Decision | Why |
|---|---|---|---|
| FFmpeg | LGPL/GPL | **Integrated** | Cutting, transitions, colour, stabilisation, chroma key, audio filters, encoding. Called as a separate program. |
| SYSTRAN/faster-whisper | MIT | **Integrated** | Speech-to-text with word timestamps; 4× faster than openai-whisper on CPU. Bengali needs `large-v3-turbo`; tested on the real shop video. |
| Breakthrough/PySceneDetect | BSD-3 | **Integrated** | Scene detection for the auto-editor and the scene-removal tool. |
| opencv/opencv | Apache-2.0 | **Integrated** | Face position for smart 9:16 reframing; thumbnail frame scoring. Pinned to 4.x because 5.x removed the Haar detector. |
| danielgatis/rembg | MIT (U²-Net Apache-2.0) | **Integrated** | AI background removal without a green screen. Streamed frame by frame. |
| OHF-Voice/piper1-gpl (piper-tts) | GPL-3.0; bn voice CC BY-SA 4.0 | **Integrated** | Offline Bengali/Hindi/English voice-over. Note the GPL obligations if you redistribute the app. |
| rany2/edge-tts | LGPL-3.0 + Microsoft service terms | Optional | Natural online bn-IN/hi-IN voices. Fallback when Piper is not wanted; for commercial scale use Azure Speech with a key. |
| pndurette/gTTS | MIT (unofficial Google endpoint) | Optional | Last-resort online TTS fallback. |
| anthropics/anthropic-sdk-python | MIT | Optional | Claude writes copy and translates/proofreads subtitles when `ANTHROPIC_API_KEY` is set. |
| WyattBlue/auto-editor | Unlicense | Evaluated | Same silence-cut idea implemented natively so cuts feed the timeline and edit plan. |
| Zulko/moviepy | MIT | Rejected | Loads frames into Python; too slow and RAM-heavy for 1–5 GB files. |
| coqui-ai/TTS (XTTS) | MPL / CPML non-commercial | Rejected | Model licence forbids commercial use; project unmaintained. |
| facebookresearch/demucs | MIT | Deferred | About 2 GB of PyTorch for stem separation; not needed for the requested features. |
| xinntao/Real-ESRGAN | BSD-3 | Deferred | Needs a GPU to be practical. |
| remotion-dev/remotion | Company licence | Rejected | Licence and render stack; FFmpeg covers titles, zooms and end cards. |
| Stability generative-models | Community licence | Not integrated | Generative video needs at least 16 GB VRAM and a licence review. |

## 4. Architecture

```
Browser (React + TypeScript, Vite)
   │  REST/JSON, chunked PUT uploads, HTTP Range streaming
FastAPI app (backend/app)
   ├── routers/        auth · uploads · assets/media · studio (projects, tools, AI) · publish · system
   ├── jobs.py         persistent DB-backed job queue + worker threads (progress, ETA, cancel, retry, restart-safe)
   ├── tasks.py        job handlers that connect the services
   ├── services/       ffmpeg · render (timeline engine) · media · analysis · autoedit · transcription · subtitles
   │                   audio · tts · background · thumbnails · content · llm · presets · fonts · storage
   ├── publishers/     YouTube · Facebook · Instagram · TikTok (official APIs, OAuth 2.0)
   ├── maintenance.py  scheduler (scheduled posts), daily DB backup, temp/upload cleanup
   └── models.py       SQLAlchemy: User, Project, Asset, UploadSession/Chunk, Job, Transcript, ContentDraft,
                       SocialAccount, OAuthState, PublishPost, AppSetting
Storage: data/originals (read-only) · derived · exports · proxies · thumbs · music · voices · models · backups · tmp
Database: SQLite (WAL) by default; PostgreSQL via VS_DATABASE_URL
```

### Design decisions

- **No video in RAM.** Every operation is an FFmpeg filter graph that streams from disk. Uploads are written chunk by chunk at their file offsets. Whisper audio is decoded in 10-minute windows. rembg handles one small frame at a time.
- **Three-stage renderer.** Each clip becomes a segment; segments are joined with `xfade`/`acrossfade` in batches of 10, which caps open decoders; a master pass adds music ducking, logo, titles, subtitles, loudness and the final codec. This keeps memory flat on long timelines and gives exact progress.
- **Redis/Celery not used.** One machine with threads driving FFmpeg subprocesses is enough. The queue is persistent in the database, and running jobs are re-queued after a crash. To scale across machines, swap `jobs.py` for Celery (handlers are plain functions).
- **Originals are never modified.** They are stored with read-only permissions. Every edit writes a new "derived" or "export" asset linked by `parent_id`. Deleting an original only hides it.
- **AI is grounded and reviewable.** The auto-editor writes a plan that lists every removed range and the reason (silence, filler, retake, low score). MANUAL mode loads that plan onto the timeline for review.

## 5. Implementation sequence (as executed)

1. Environment and repository inspection; download and probe of the real test footage (92 s, 1080p, Bengali speech).
2. Spike tests of the AI components on that footage: Whisper (small: unusable for Bengali; large-v3-turbo: usable), Piper bn/hi voices, rembg.
3. Backend core: configuration, models, auth and roles, job queue.
4. Media services: chunked upload, validation, proxy, render engine, export formats, hardware detection.
5. AI services: analysis, auto-edit, audio, TTS and dubbing, background, thumbnails, content, subtitles.
6. Publishing: OAuth flows and uploaders, drafts, confirmation, scheduler, retries, history.
7. Frontend: all 16 sections.
8. Tests: unit tests, API tests with real FFmpeg on synthetic media, mocked publishing APIs, end-to-end run on the real footage. Bugs found during testing were fixed (see Testing Report).
9. Documentation and deployment files.
