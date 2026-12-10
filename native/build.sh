#!/bin/bash
# Baut das native Programm: Oberfläche einbetten, Windows-Exe (MinGW) und Linux-Testversion
set -e
cd "$(dirname "$0")"
mkdir -p build
python3 tools/embed.py ui/index.html build/ui_html.cpp
FLAGS="-O3 -march=x86-64-v2 -fopenmp -std=c++17 -Iapp"
[ build/sqlite3_win.o -nt app/sqlite3.c ] || x86_64-w64-mingw32-gcc-posix -O2 -c app/sqlite3.c -o build/sqlite3_win.o -DSQLITE_THREADSAFE=1 -DSQLITE_OMIT_LOAD_EXTENSION
[ build/sqlite3_linux.o -nt app/sqlite3.c ] || gcc -O2 -c app/sqlite3.c -o build/sqlite3_linux.o -DSQLITE_THREADSAFE=1 -DSQLITE_OMIT_LOAD_EXTENSION
x86_64-w64-mingw32-windres res_win/app.rc -O coff -o build/app_res.o   # Programm-Symbol (Logo)
x86_64-w64-mingw32-g++-posix $FLAGS -static -static-libgcc -static-libstdc++ -o build/chip-compass.exe app/main.cpp core/solver.cpp core/solver3.cpp build/ui_html.cpp build/sqlite3_win.o build/app_res.o -lws2_32 -lshell32 -liphlpapi -mwindows
g++ $FLAGS -o build/chip-compass app/main.cpp core/solver.cpp core/solver3.cpp build/ui_html.cpp build/sqlite3_linux.o -lpthread
echo "native ok: $(stat -c %s build/chip-compass.exe) Bytes"
