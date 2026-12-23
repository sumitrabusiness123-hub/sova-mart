#!/usr/bin/env bash
# Linux/macOS: install (first run) and start Sova Studio on http://localhost:8000
set -e
cd "$(dirname "$0")"
command -v ffmpeg >/dev/null || { echo "FFmpeg is required: sudo apt install ffmpeg  (or brew install ffmpeg)"; exit 1; }
if [ ! -d backend/.venv ]; then
  python3 -m venv backend/.venv
  backend/.venv/bin/pip install --upgrade pip
  backend/.venv/bin/pip install -r backend/requirements.txt
fi
[ -f backend/.env ] || cp backend/.env.example backend/.env
if [ ! -d frontend/dist ]; then (cd frontend && npm ci && npm run build); fi
export HF_HUB_DISABLE_XET=1
cd backend && exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
