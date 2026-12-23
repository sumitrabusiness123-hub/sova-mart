@echo off
REM Windows: install (first run) and start Sova Studio on http://localhost:8000
cd /d "%~dp0"
where ffmpeg >nul 2>nul || (echo FFmpeg not found. Run:  winget install Gyan.FFmpeg   then open a NEW terminal. & pause & exit /b 1)
where py >nul 2>nul || (echo Python not found. Run:  winget install Python.Python.3.12 & pause & exit /b 1)
if not exist backend\.venv (
  py -3.12 -m venv backend\.venv || py -3 -m venv backend\.venv
  backend\.venv\Scripts\python -m pip install --upgrade pip
  backend\.venv\Scripts\pip install -r backend\requirements.txt
)
if not exist backend\.env copy backend\.env.example backend\.env
if not exist frontend\dist (
  where npm >nul 2>nul || (echo Node.js not found. Run:  winget install OpenJS.NodeJS.LTS & pause & exit /b 1)
  pushd frontend & call npm ci & call npm run build & popd
)
set HF_HUB_DISABLE_XET=1
start "" http://localhost:8000
cd backend
.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000
