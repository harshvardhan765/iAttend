@echo off
color 0b
title iAttend Local Server Launcher
echo ==============================================
echo        Starting iAttend Local Server
echo ==============================================
echo.

echo [1/3] Checking backend folder...
cd backend
if not exist node_modules (
    echo [2/3] First time setup: Installing backend packages...
    call npm install
) else (
    echo [2/3] Backend packages already installed.
)

echo.
echo [3/3] Starting backend API on Port 3001...
start "iAttend Backend API" cmd /c "npm start"

cd ..
echo.
echo Launching Frontend...
start "" "frontend\index.html"

echo ==============================================
echo 1. The backend server is now running in a separate window.
echo 2. Your browser should open automatically.
echo    If it doesn't, just double-click 'frontend\index.html'.
echo 3. Keep the backend window open while using the app!
echo ==============================================
pause
