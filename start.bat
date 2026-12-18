@echo off
title Zoro Companion
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed.
  echo  Install the LTS version from https://nodejs.org and run this file again.
  echo.
  start https://nodejs.org
  pause
  exit /b 1
)

rem Step 1: install packages, first run only
if not exist "node_modules\electron\package.json" (
  echo.
  echo  [1/2] First run: installing packages. This takes 1-3 minutes...
  echo        Yellow "npm warn" lines are normal, ignore them.
  echo.
  call npm install --no-audit --no-fund
  if not exist "node_modules\electron\package.json" (
    echo.
    echo  Install failed. Check your internet connection and run start.bat again.
    pause
    exit /b 1
  )
)

rem Step 2: Electron 45+ downloads electron.exe separately, not during npm install
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo  [2/2] Downloading the Electron app engine, about 120 MB. Please wait...
  echo.
  call node "node_modules\electron\install.js"
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo  Electron download failed. Check your internet, then:
  echo    1. delete the folder  node_modules\electron
  echo    2. run start.bat again
  echo  On office/college Wi-Fi a mobile hotspot often helps.
  pause
  exit /b 1
)

echo.
echo  Starting Zoro... he lives in the system tray, next to the clock.
echo  You can close this window.
start "" "node_modules\electron\dist\electron.exe" .
