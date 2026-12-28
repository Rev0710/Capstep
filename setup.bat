@echo off
title Capstep setup
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org, then run setup again.
  pause
  exit /b 1
)
node setup.mjs
echo.
pause
