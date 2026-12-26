@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Chip Compass Test
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0dateien\test.ps1"
echo.
pause
