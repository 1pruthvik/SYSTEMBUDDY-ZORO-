@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
call npm run build
echo.
echo  Done! Installer and portable .exe are in the "dist" folder.
pause
