@echo off
rem Sova Video Studio - double-click to start on Windows.
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo FFmpeg is not installed. Open PowerShell and run:  winget install Gyan.FFmpeg
  echo Then close this window and double-click start-studio.bat again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing for the first time...
  call npm install --omit=dev
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)
if "%PORT%"=="" set PORT=4000
start "" http://localhost:%PORT%
call npm start
pause
