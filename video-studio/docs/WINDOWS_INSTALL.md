# Windows Installation Guide (Windows 10 / 11)

**বাংলা সারসংক্ষেপ:**
1. নিচের `winget` কমান্ড দিয়ে FFmpeg, Python, Node.js আর Git ইনস্টল করুন।
2. রিপোজিটরি ক্লোন করুন।
3. `video-studio\start.bat` ফাইলে ডাবল-ক্লিক করুন।
4. ব্রাউজারে http://localhost:8000 খুলুন।
5. প্রথম যে অ্যাকাউন্ট তৈরি করবেন, সেটাই অ্যাডমিন হবে।

## 1. Requirements

| | Minimum | Recommended |
|---|---|---|
| CPU | 4 cores | 8+ cores |
| RAM | 8 GB | 16 GB+ |
| Disk | 20 GB free plus about 3× the size of your footage | SSD |
| GPU | none | NVIDIA (faster encoding with NVENC and much faster AI) |

## 2. Install the tools

Open **PowerShell** (Start → type "PowerShell") and run each command:

```bash
winget install --id Gyan.FFmpeg -e
```

```bash
winget install --id Python.Python.3.12 -e
```

```bash
winget install --id OpenJS.NodeJS.LTS -e
```

```bash
winget install --id Git.Git -e
```

**Close PowerShell and open a new one** so the new programs are found. Then check:

```bash
ffmpeg -version
```

```bash
py -3.12 --version
```

## 3. Get the code

```bash
cd $HOME\Documents
```

```bash
git clone https://github.com/sumitrabusiness123-hub/sova-mart.git
```

## 4. Start

Double-click `Documents\sova-mart\video-studio\start.bat`.

The first start takes 5–10 minutes: it creates a Python environment, installs the packages and builds the web interface. Later starts take a few seconds. Your browser opens **http://localhost:8000**; create the first account there, and it becomes the administrator.

Keep the black console window open while you use the app. Closing it stops the server. Jobs that were running restart automatically next time.

## 5. Optional settings

Edit `video-studio\backend\.env` in Notepad (it is created on first start from `.env.example`):

- `VS_DATA_DIR=D:/SovaStudioData` stores all videos on another drive.
- `ANTHROPIC_API_KEY=...` turns on AI-written captions, subtitle translation and proofreading.
- YouTube, Facebook, Instagram and TikTok keys are described in [API_SETUP.md](API_SETUP.md).

Restart `start.bat` after changing `.env`.

## 6. NVIDIA GPU (optional, faster)

- **Video encoding:** with an up-to-date NVIDIA driver, NVENC is detected automatically (Settings → System shows `h264_nvenc`).
- **Speech recognition on GPU:** install the CUDA 12 runtime with cuDNN 9. Whisper then uses the GPU automatically (`VS_WHISPER_DEVICE=auto`).
- **Background removal on GPU:** run this, then restart:

```bash
video-studio\backend\.venv\Scripts\pip install onnxruntime-gpu
```

## 7. Fonts for Bengali / Hindi

Windows already includes **Nirmala UI**, which covers Bengali and Devanagari; the app uses it automatically. For a different look, copy any `.ttf` (for example Noto Sans Bengali) into `data\fonts`.

## 8. First-run downloads

The first time you use these features, the app downloads (internet needed once):

- the Whisper speech model (Bengali uses `large-v3-turbo`, about 1.6 GB)
- Piper voices (about 60–80 MB each)
- the rembg background model (about 170 MB)

## 9. Updating

```bash
cd $HOME\Documents\sova-mart
```

```bash
git pull
```

Then delete the `video-studio\frontend\dist` folder (so the interface is rebuilt) and start `start.bat` again. Your data folder is never touched by updates.

## 10. Run at Windows startup (optional)

Press `Win+R`, type `shell:startup`, and put a shortcut to `start.bat` in that folder.
