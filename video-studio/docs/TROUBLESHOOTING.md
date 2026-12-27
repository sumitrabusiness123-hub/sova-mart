# Troubleshooting

Logs: `data/logs/studio.log` (admins can also read it via `GET /api/admin/logs`). Failed jobs show the error in **Rendering Queue**; click **Retry** after fixing the cause.

| Problem | Cause | Fix |
|---|---|---|
| `start.bat` says *FFmpeg not found* | FFmpeg not on PATH | Run `winget install Gyan.FFmpeg`, then open a **new** terminal |
| Upload stops at some % | Network dropped | Press **Resume**; only missing chunks are re-sent. Uploads untouched for 48 h are cleaned up |
| *File content does not match a supported media format* | Renamed/corrupt file | Re-export the file from the camera or phone app |
| *Not enough free disk space* | Disk almost full | Free space or set `VS_DATA_DIR` to a bigger drive |
| First transcription very slow / stuck at "Loading speech model" | Model downloading (about 1.6 GB for Bengali) | Wait once; later runs are fast. If downloads fail behind a proxy, keep `HF_HUB_DISABLE_XET=1` (the start scripts set it) |
| Bengali subtitles have spelling mistakes | Whisper's Bengali accuracy is limited | Use *AI proofread* (needs Claude key) or edit lines in Subtitle Studio; speak clearly with less background music |
| Repeated words in transcript ("একে একে একে") | Whisper repetition on noisy audio | Already suppressed. Run *Enhance audio* first, then transcribe the enhanced file |
| Boxes instead of Bengali letters in titles | No Bengali font | Windows has Nirmala UI. On Linux run `sudo apt install fonts-noto-core`, or copy a `.ttf` into `data/fonts` |
| *All TTS engines failed* | No internet for online voices and the Piper voice is not downloaded yet | Connect once so the Piper voice downloads (then it works offline), or choose another voice |
| *Translation needs ANTHROPIC_API_KEY* | No Claude key | Add `ANTHROPIC_API_KEY` to `backend/.env` and restart, or translate manually |
| AI background removal is slow | CPU only | Lower *mask resolution*, raise *every Nth frame* to 3, or install `onnxruntime-gpu` with an NVIDIA GPU |
| Export uses CPU although I have NVIDIA | Old driver or NVENC unavailable | Update the NVIDIA driver; Settings → System lists detected encoders. Untick "Use GPU encoder" to force CPU |
| *Facebook/TikTok: redirect_uri mismatch* | Redirect URI differs | Copy the exact URI shown on the Publishing page into the developer console; production needs HTTPS |
| YouTube video stays private | Unverified Google API project | Google locks API uploads to private until the project passes audit. Publish manually in YouTube Studio or request audit |
| TikTok post is private | Unaudited TikTok app | TikTok only allows SELF_ONLY until your app is audited |
| *Instagram processing failed* | Video doesn't meet Reels specs | Use the Social Resizer *Instagram Reels* preset (9:16, H.264/AAC, ≤ 3 min) |
| Scheduled Instagram/TikTok post not sent | Server was off at that time | These platforms have no API scheduling, so the app must be running. The post is sent as soon as the server is back |
| Job stuck in *queued* | All workers busy | Wait, or raise `VS_WORKER_THREADS` (each render uses several cores) |
| Forgot admin password | — | Stop the app and run `python -c "from app.security import hash_password;print(hash_password('NewPass123'))"` in `backend`. Put the result in `users.password_hash` with any SQLite editor (DB Browser for SQLite) |
| Restore database backup | — | Stop the app and copy `data/backups/studio_YYYYMMDD_HHMMSS.db` over `data/studio.db` |
