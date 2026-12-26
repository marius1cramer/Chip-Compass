@echo off
chcp 65001 >nul
title Chip Compass: ICM rechnen
cd /d "%~dp0"
set "ICM_ZIEL=%~dp0."
dateien\node.exe "dateien\werkzeuge\pc-rechnen\start.js"
echo.
pause
