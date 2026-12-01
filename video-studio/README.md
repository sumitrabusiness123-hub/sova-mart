# Sova Video Studio

A video editor for Sova Mart that runs on your own computer. Upload a phone video, cut it,
add titles, captions, music and the shop logo, let AI make the first cut, preview it, and
download a finished MP4 for YouTube, Instagram Reels, Facebook or WhatsApp.

Everything is processed locally with [FFmpeg](https://ffmpeg.org). Your videos never leave
your computer, except the optional AI assistant, which sends the edit settings and measured
facts (length, pauses, shot changes) to Claude, but never the video itself.

## What it does

| Area | Features |
|---|---|
| **Upload** | Drag and drop or choose files: MP4, MOV (iPhone/Android), MKV, AVI…; music (MP3, M4A, WAV); logos (PNG, JPG). Upload progress, size limit, file check. iPhone HDR and rotated videos are handled automatically. |
| **Timeline** | Thumbnails and sound waveform, zoom, click or drag to move, **split** (S), **delete clip**, drag clip edges to trim, set start/end at playhead (`[` `]`), **reorder** clips, **restore** a cut part, undo/redo (Ctrl+Z / Ctrl+Shift+Z). Pauses and shot changes are marked. |
| **Live preview** | Plays the edit as it will look: cuts, speed, framing (9:16, 1:1…), colour, titles, captions, logo and fades, with no waiting. **Render preview** makes an exact low-resolution MP4. |
| **Format** | Aspect ratio (original, 16:9, 9:16, 1:1, 4:5) with blurred background, crop (with position) or black bars; rotate; mirror; speed 0.25×–4× (sound keeps its pitch); fade in/out. |
| **Look** | Colour styles: Cinematic, Warm, Cool, Vivid, Vintage, Black & white. Brightness, contrast, saturation, sharpen, cinema bars. Logo/watermark with position, size and opacity. |
| **Text** | Titles with timing, position, size, colour and box. Captions: type them, or import/export `.srt`. English, Bengali (বাংলা) and Hindi (हिन्दी) with the bundled font. |
| **Audio** | Volume, remove original sound, loudness levelling to −14 LUFS (the social-media standard), noise reduction, background music that loops, and automatic **ducking** (music gets quieter while people talk). |
| **AI** | Run locally with no account: **Remove pauses**, **Split at shot changes**, **Smart Short** (vertical 9:16, pauses removed, loudness levelled, up to N seconds). With an Anthropic API key: **Ask Claude**, e.g. “make a 30 second reel with a warm look and the title *Diwali Offer*”. Every AI change can be undone. |
| **Export** | MP4 (H.264 + AAC) at 480p–4K, three quality levels, frame rate, file name. Renders run in a queue with progress and cancel; download with one click. |
| **Projects** | Every change saves automatically. Reopen projects later; one video can have several projects (for example a YouTube version and a Reel). |

## Install and run

You need **Node.js 22.5 or newer** and **FFmpeg 6 or newer**.

### Windows

1. Install Node.js LTS from <https://nodejs.org>.
2. Install FFmpeg. Open PowerShell and run:

   ```bash
   winget install Gyan.FFmpeg
   ```

3. Download this repository (green **Code** button → *Download ZIP*, or `git clone`), open the
   `video-studio` folder and double-click **`start-studio.bat`**. The studio opens in your browser
   at <http://localhost:4000>.

### macOS / Linux

```bash
brew install ffmpeg        # macOS  (Linux: sudo apt install ffmpeg)
```

```bash
cd video-studio
```

```bash
npm install
```

```bash
npm start
```

Then open <http://localhost:4000>.

## Turning on the AI assistant (optional)

The automatic edits work without any account. The **Ask Claude** box needs an Anthropic API key
from <https://console.anthropic.com> (billed per use by Anthropic). Set it in the terminal that
starts the studio. Never put it in a file in this repository.

PowerShell (Windows):

```bash
$env:ANTHROPIC_API_KEY = "paste-your-key-here"; npm start
```

macOS / Linux:

```bash
ANTHROPIC_API_KEY=paste-your-key-here npm start
```

The assistant uses Claude Opus 5.5 (`claude-opus-5-5`) by default; change it with `STUDIO_AI_MODEL`.

## Settings (environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Web port |
| `HOST` | `127.0.0.1` | Set `0.0.0.0` to use the studio from other devices on your network (set a password too) |
| `STUDIO_PASSWORD` | – | Turns on a login (user name `studio`) |
| `STUDIO_DATA_DIR` | `video-studio/data` | Where uploads, projects and renders are stored |
| `MAX_UPLOAD_MB` | `4096` | Largest file you can upload |
| `RENDER_CONCURRENCY` | `1` | How many renders run at once |
| `FFMPEG_PATH`, `FFPROBE_PATH` | `ffmpeg`, `ffprobe` | Use a specific FFmpeg |
| `FFMPEG_THREADS` | FFmpeg's choice | Limit CPU threads per render |
| `STUDIO_FONT` | bundled font | A different `.ttf` for titles and captions |
| `ANTHROPIC_API_KEY` | – | Enables the Claude assistant |
| `STUDIO_AI_MODEL` | `claude-opus-5-5` | Claude model for the assistant |

## Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Play / pause |
| S | Split clip at playhead |
| Delete | Delete selected clip |
| `[` / `]` | Selected clip starts / ends at playhead |
| ← / → | Move 0.1 s (Shift: 1 s) |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+Enter | Send the AI request |

## How it works

```
browser (public/)                       server (server/)                         FFmpeg
───────────────────                     ────────────────                         ──────
upload ───────── POST /api/media ─────▶ save, ffprobe check ───────────────────▶ 720p preview copy, thumbnails,
                                                                                 waveform, pause + shot detection
edit (live preview, undo, autosave) ──▶ PUT /api/projects/:id  (validated spec, SQLite)
AI / automatic edits ─────────────────▶ POST …/auto, …/ai  ──▶ Claude (optional, settings only)
render / export ──────────────────────▶ POST …/render ──▶ queue ─▶ one filter graph ─▶ MP4 (H.264/AAC)
download ◀──────────────────────────── GET /api/renders/:id/file (range requests, attachment)
```

- `public/lib/spec.js` – the edit document and its validation, shared by browser and server.
- `server/render.js` – turns an edit into one FFmpeg command (cuts, speed, framing, colour, text, logo, audio mix).
- `server/ffmpeg.js` – runs FFmpeg/FFprobe without a shell; preview copy, analysis, HDR tone-mapping.
- `server/ai.js` – the Claude assistant (structured JSON output, validated before use).
- `server/app.js` – HTTP API, uploads, job queue, security headers.

## Checks and tests

```bash
npm run build
```

checks every file, imports every module and confirms FFmpeg and the font are available.

```bash
npm test
```

runs 42 tests. They render real videos with FFmpeg (cuts, reordering, speed, every aspect and colour
style, titles, logo, music ducking, a video with no sound, a rotated iPhone-style HDR clip) and drive
the whole HTTP API, from upload to MP4 download.

## Known limitations

- **Bengali and Hindi joined letters (conjuncts)** such as ক্ষ may be drawn as separate letters,
  depending on how your FFmpeg was built. Plain letters, vowel signs and English render correctly.
- **Captions are not written automatically from speech.** Type them or import an `.srt` file
  (for example from YouTube Studio's automatic captions). The AI assistant cannot hear the audio.
- The live view approximates colour styles in the browser; **Render preview** shows the exact result.
- Background music is heard in Render preview and exports, not in the live view.
- Transitions between clips are straight cuts (fades apply to the start and end of the video).
