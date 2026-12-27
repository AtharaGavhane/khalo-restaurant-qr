@echo off
title Khalo - Pune Restaurant QR Ordering System
echo.
echo ====================================================
echo   KHALO - Pune Restaurant QR Ordering System
echo ====================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Install Node.js 18+ from https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo [INFO] Created .env from .env.example
    echo [ACTION] Please edit .env with your MySQL DB_PASSWORD, save it, then press any key to continue...
    notepad .env
    pause
  )
)

if not exist "node_modules" (
  echo [INFO] Installing npm dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your internet connection.
    pause
    exit /b 1
  )
)

echo [INFO] Initializing MySQL database schema ^& Pune sample data...
call npm run init-db
if errorlevel 1 (
  echo.
  echo [WARNING] Could not initialize MySQL database yet.
  echo Make sure MySQL Server is running and DB_PASSWORD in .env is correct.
  echo Starting server anyway so you can inspect the error message...
  echo.
)

start "" "http://localhost:3000"
echo [INFO] Starting Khalo server at http://localhost:3000 ...
call npm start
pause
