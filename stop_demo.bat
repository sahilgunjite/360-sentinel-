@echo off
setlocal enabledelayedexpansion
title SENTINEL 360 - Stop Demo Servers

echo Stopping SENTINEL 360 backend (8005) and frontend (5175)...

for %%P in (8005 5175) do (
    for /f "tokens=5" %%A in ('netstat -ano ^| findstr ":%%P " ^| findstr "LISTENING"') do (
        echo Terminating PID %%A on port %%P...
        taskkill /PID %%A /F /T >nul 2>&1
    )
)

echo Done. Ports 8005 and 5175 have been released.
endlocal
