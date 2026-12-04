@echo off
setlocal enabledelayedexpansion
title SENTINEL 360 - Demo Launcher

set "ROOT_DIR=%~dp0"
set "BACKEND_DIR=%ROOT_DIR%backend"
set "FRONTEND_DIR=%ROOT_DIR%frontend"
set "BACKEND_PORT=8005"
set "FRONTEND_PORT=5175"

echo ==================================================
echo   SENTINEL 360 - Local Demo Launcher
echo ==================================================

if not exist "%BACKEND_DIR%\.venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at "%BACKEND_DIR%\.venv".
    echo Please create it and install requirements.txt before running start_demo.bat.
    pause
    exit /b 1
)

if not exist "%FRONTEND_DIR%\node_modules" (
    echo [ERROR] Frontend dependencies not installed in "%FRONTEND_DIR%\node_modules".
    echo Run "npm.cmd install" inside frontend\ first.
    pause
    exit /b 1
)

netstat -ano | findstr ":%BACKEND_PORT% " | findstr "LISTENING" >nul
if %errorlevel%==0 (
    echo [INFO] Backend is already running on port %BACKEND_PORT%. Skipping duplicate start.
) else (
    echo [1/2] Starting FastAPI backend on http://127.0.0.1:%BACKEND_PORT% ...
    start "SENTINEL 360 Backend" cmd /k "cd /d ""%BACKEND_DIR%"" && call .venv\Scripts\activate.bat && python -m uvicorn app.main:app --host 127.0.0.1 --port %BACKEND_PORT%"
)

netstat -ano | findstr ":%FRONTEND_PORT% " | findstr "LISTENING" >nul
if %errorlevel%==0 (
    echo [INFO] Frontend is already running on port %FRONTEND_PORT%. Skipping duplicate start.
) else (
    echo [2/2] Starting React + Vite dashboard on http://127.0.0.1:%FRONTEND_PORT% ...
    start "SENTINEL 360 Frontend" cmd /k "cd /d ""%FRONTEND_DIR%"" && npm.cmd run dev"
)

echo Waiting for servers to initialize...
timeout /t 4 /nobreak >nul

echo Opening http://127.0.0.1:%FRONTEND_PORT% in your browser...
start "" "http://127.0.0.1:%FRONTEND_PORT%"

echo.
echo SENTINEL 360 is running:
echo   Dashboard : http://127.0.0.1:%FRONTEND_PORT%
echo   API Docs  : http://127.0.0.1:%BACKEND_PORT%/docs
echo Run stop_demo.bat to shut down both servers cleanly.
endlocal
