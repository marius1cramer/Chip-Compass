@echo off
chcp 65001 >nul
title Chip Compass: Turnier rechnen
cd /d "%~dp0"
set "ICM_ZIEL=%~dp0."
dateien\node.exe "dateien\werkzeuge\pc-rechnen\turnier.js"
echo.
pause
