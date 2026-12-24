@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 or later is required. Nothing was installed.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo Build the application first with npm run build.
  pause
  exit /b 1
)
echo Opening the server at http://127.0.0.1:4317
echo Open that URL in your browser. Press Ctrl+C here to stop this app.
call npm run start
if errorlevel 1 pause
