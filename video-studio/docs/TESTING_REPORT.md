# Testing Report

Environment: Linux, 4 CPU cores, 15 GB RAM, no GPU, FFmpeg 6.1, Python 3.13, Node 22.

Run the suite with:

```bash
cd video-studio/backend && .venv/bin/python -m pytest
```

## 1. Automated tests — 48 passed

| Area | Tests | What is verified |
|---|---|---|
| Security | password hashing, token encryption, roles, weak passwords, wrong login, viewer cannot write, admin-only endpoints | |
| Upload | wrong extension (415), over limit (413), **fake file disguised as .mp4 rejected by content check**, multi-chunk resumable upload (odd chunks, reconnect, server reports what it has, `complete` lists missing chunks, duplicate chunk harmless, wrong-size chunk rejected) | 8 MB file in 1 MB chunks |
| Large-file design | streamed chunk writes at offsets, sparse pre-allocation, disk-space check, streamed waveform / Whisper windows / rembg frames | Code paths covered by the tests above; a 5 GB file was **not** uploaded in this environment (disk quota) |
| Ingest | proxy, thumbnail, filmstrip, waveform; HTTP Range streaming (206); media token bound to one asset | |
| Originals | delete → hidden only; file on disk is read-only | |
| Editing | trim, speed 2× and 0.5×, crop + rotate, colour grade, zoom + fades, stabilisation, remove ranges + logo watermark + Bengali title, split, merge with transition (exact durations), compress | Durations within ±0.2 s |
| Rendering | timeline with transition, Bengali title, speed, colour, punch zoom, ducked music, burned Bengali subtitles → **MP4, WebM, MOV, MKV, AVI** at 720p/1080p and 24/25/30/60 fps | Exact size, fps, duration; SRT sidecar |
| Anamorphic phone video | 1920×1080 file with SAR 81:256 (iPhone portrait) | Detected as 9:16, rendered 720×1280 without stretching |
| Validation | invalid in/out, unknown transition, empty timeline | 400 errors |
| Social resizer | Shorts (9:16) + Instagram feed (1:1) | Correct sizes |
| Analysis | scene change found at 4.0 s; silences found | |
| Thumbnails | AI frame ranking + vertical size | |
| Audio | denoise + voice EQ + echo reduction + loudness | Output measured at −14 ± 2.5 LUFS |
| Voice | music bed length; English voice-over (flite, offline) mixed into video | Bengali/Hindi Piper voices verified separately (below) |
| Background | chroma key | Corner pixel changes from green to the chosen blue |
| AI auto edit | plan + render to 9:16 720p on synthetic talk clip | Removed ranges, end card, music, output size; source file unchanged |
| Jobs | cancel queued/running job, retry | |
| Content & subtitles | template content (bn/hi/en), draft editing, SRT import, timing shift, SRT export, translation refused without key (412), attaching subtitles re-timed to project clips | |
| Publishing (mocked official endpoints) | YouTube resumable upload (308 resume, contiguous chunks, scheduled `publishAt` forces private, thumbnail), Facebook chunked upload phases + scheduling, Instagram Reels container → rupload → status poll → publish, TikTok privacy forced to the allowed `SELF_ONLY`, publish without `confirm` refused, failure recorded with error → retry → published with history, Instagram scheduling via scheduler, OAuth refused when not configured, invalid OAuth state rejected | |
| System | FFmpeg info, repository registry with licences and installed versions, DB backup, cleanup | |

## 2. Real-footage end-to-end (owner's video "Img 2453.mp4")

92 s, iPhone portrait 9:16 (stored anamorphic), Bengali speech, shop interior.

| Step | Result |
|---|---|
| Chunked upload (11 × 8 MB, out of order + duplicate) | 1.7 s locally; asset detected as 1920×3414 (9:16) |
| Proxy + thumbnail + filmstrip + waveform | about 40 s |
| Whisper `small` (Bengali) | **Unusable**: language detected (bn, 0.83) but garbled text. The app therefore upgrades Bengali to `large-v3-turbo` automatically |
| Whisper `large-v3-turbo` (Bengali, CPU int8) | About 70 s for 92 s of audio. Readable Bengali with phonetic spelling errors (e.g. "আমি রুপক, সোভা মার্টে আপনাকে আবার স্বাগতম…") and some repetition loops; repetition penalties were added |
| Piper TTS Bengali (`bn_BD-google-medium`) and Hindi (`hi_IN-priyamvada-medium`) | Generated correctly offline |
| rembg U²-Net human segmentation | Mask generated for a frame of the video |
| AI auto edit (first run) | 91.7 s → 84.7 s; 10 pauses removed; 11 clips + end card; 32 Bengali subtitle cues; music bed; template copy. **Frame inspection showed stretched video and boxes instead of Bengali title text, fixed below** |
| AI auto edit (final run, after fixes) | Output **1080×1920 (9:16)**, 84.8 s, no stretching; Bengali opening hook and end card ("এখনই দোকানে আসুন!") render correctly; −15.1 LUFS integrated |
| Crash recovery | The container was restarted in the middle of this job; on server start the job was re-queued automatically and finished on attempt 2 |

### Bugs found by testing and fixed

1. Faster-whisper + PyAV 19 incompatibility → audio is now decoded by FFmpeg and passed as samples (also bounds memory).
2. OpenCV 5 removed the Haar face detector → pinned OpenCV 4.x.
3. `xfade` timebase mismatches after `concat` → inputs normalised to a common timebase; batched joins had a file-name collision → fixed. Both covered by tests.
4. Progress mapping went wrong in nested stages → fixed.
5. **Anamorphic phone video rendered stretched** (found by inspecting output frames) → square-pixel conversion in render, proxy, thumbnails and compression; display size now honours SAR; auto-edit defaults to the source orientation. Regression test added.
6. Bengali titles drawn as boxes (bold font lacked Bengali glyphs) → font choice now verifies glyph coverage; emoji stripped from burned-in text; long titles auto-shrink.
7. TTS temp file collided with a `.wav` output → fixed (found by tests).
9. Subtitle lines could start with a detached Bengali vowel sign (Whisper splits tokens inside words) → lines never break before a combining mark. Unit test added.
10. Raw multi-line FFmpeg logs shown as job errors → errors now lead with the meaningful line; full log expandable.
8. Hugging Face "Xet" downloads blocked by proxies → plain HTTPS downloads forced.

## 3. Not verified here (honest limits)

| Item | Why | How to verify |
|---|---|---|
| Live publishing to real YouTube / Facebook / Instagram / TikTok accounts | Needs the owner's developer apps and accounts | Follow [API_SETUP.md](API_SETUP.md), connect, publish a private test video |
| Claude content writing, translation, proofreading | No API key in this environment | Set `ANTHROPIC_API_KEY`, generate content in the Content Writer |
| Online TTS voices (edge-tts, gTTS) | These hosts are blocked in this environment; the app falls back to Piper automatically | Use a voice marked "online" with internet access |
| GPU paths (NVENC, CUDA Whisper, onnxruntime-gpu) | No GPU here | Settings → System shows detected encoders |
| 1–5 GB uploads | Disk quota | Streaming design is covered; try a large file locally |
| Windows | Tested on Linux; the scripts and paths are written for Windows (`start.bat`, Nirmala UI fonts) | Follow [WINDOWS_INSTALL.md](WINDOWS_INSTALL.md) |
| Docker image build | Not built in this session | `docker compose up --build` |
