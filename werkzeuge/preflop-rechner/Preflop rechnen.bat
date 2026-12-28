@echo off
chcp 65001 >nul
title Chip Compass: Preflop mit allen Spielern rechnen
cd /d "%~dp0"
if not exist handgruppen.bin if exist ..\Preflop-Rechner\handgruppen.bin copy /y ..\Preflop-Rechner\handgruppen.bin . >nul
if not exist kontrolle mkdir kontrolle

call :rechne 100 1000
if errorlevel 3 goto halt
call :rechne 30 1000
if errorlevel 3 goto halt
call :rechne 20 1000
if errorlevel 3 goto halt
call :rechne 150 1000
if errorlevel 3 goto halt
call :rechne 50 1000
if errorlevel 3 goto halt
call :rechne 25 1000
if errorlevel 3 goto halt
call :rechne 40 1000
if errorlevel 3 goto halt
call :rechne 15 1000
if errorlevel 3 goto halt
call :rechne 75 1000
if errorlevel 3 goto halt
call :rechne 200 1000
if errorlevel 3 goto halt
call :rechne 125 1000
if errorlevel 3 goto halt
call :rechne 60 1000
if errorlevel 3 goto halt
call :rechne 35 1000
if errorlevel 3 goto halt
call :rechne 175 1000
if errorlevel 3 goto halt
call :rechne 17 1000
if errorlevel 3 goto halt

if not exist kontrolle\handgruppen.bin copy /y handgruppen.bin kontrolle >nul
echo.
echo Kontrolle mit anderen Zufallszahlen:
call :rechne 100 1000 --saat 2 --ordner kontrolle
if errorlevel 3 goto halt
echo.
echo Durchgang 1 ist fertig, die Ergebnisse sind schon brauchbar. Sag Claude im Projekt Bescheid.
echo Durchgang 2 macht sie genauer und laeuft jetzt weiter. Anhalten mit S.

call :rechne 100 3000
if errorlevel 3 goto halt
call :rechne 30 3000
if errorlevel 3 goto halt
call :rechne 20 3000
if errorlevel 3 goto halt
call :rechne 150 3000
if errorlevel 3 goto halt
call :rechne 50 3000
if errorlevel 3 goto halt
call :rechne 25 3000
if errorlevel 3 goto halt
call :rechne 40 3000
if errorlevel 3 goto halt
call :rechne 15 3000
if errorlevel 3 goto halt
call :rechne 75 3000
if errorlevel 3 goto halt
call :rechne 200 3000
if errorlevel 3 goto halt
call :rechne 125 3000
if errorlevel 3 goto halt
call :rechne 60 3000
if errorlevel 3 goto halt
call :rechne 35 3000
if errorlevel 3 goto halt
call :rechne 175 3000
if errorlevel 3 goto halt
call :rechne 17 3000
if errorlevel 3 goto halt

echo.
echo Alles fertig. Sag Claude im Projekt Bescheid.
pause
exit /b

:rechne
echo.
echo === %1 bb, bis %2 Millionen Haende ===
preflop-rechner.exe --spieler 9 --stack %1 --ziel %2 %3 %4 %5 %6
if errorlevel 3 exit /b 3
if errorlevel 1 echo Dieser Stack wurde uebersprungen, siehe Meldung darueber.
exit /b 0

:halt
echo.
echo Angehalten. Beim naechsten Start geht es an dieser Stelle weiter.
pause
