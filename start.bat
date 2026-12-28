@echo off
title Capstep
cd /d "%~dp0"
if not exist "server\.env" (
  echo Please double-click setup.bat first.
  pause
  exit /b 1
)
start "Capstep server" /d "%~dp0server" cmd /k npm run dev
start "Capstep app" /d "%~dp0client" cmd /k npm run dev
echo Opening Capstep in your browser...
timeout /t 8 /nobreak >nul
start "" http://localhost:5173
