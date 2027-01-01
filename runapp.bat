@echo off
setlocal
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.env" (
  echo backend\.env was not found. Create it from backend\.env-example first.
  pause
  exit /b 1
)

if not exist "%ROOT%frontend\node_modules" (
  echo Frontend packages are missing. Run "npm install" in the frontend folder once.
  pause
  exit /b 1
)

where python.exe >nul 2>nul
if errorlevel 1 (
  echo Python was not found. Install Python and add it to PATH.
  pause
  exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Install Node.js first.
  pause
  exit /b 1
)

start "NEXT Backend (8000)" cmd /k "cd /d ""%ROOT%backend"" && python.exe -m uvicorn app.main:app --reload --port 8000"
start "NEXT Frontend (5173)" cmd /k "cd /d ""%ROOT%frontend"" && npm.cmd run dev"

timeout /t 5 /nobreak >nul
start "" "http://localhost:5173"
endlocal
