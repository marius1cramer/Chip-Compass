#!/bin/bash
# Baut out/chip-compass-preflop-rechner-3.zip für Windows (braucht mingw-w64).
set -e
cd "$(dirname "$0")"
O=$PWD/../../out/chip-compass-preflop-rechner-3.zip; Z=$(mktemp -d); D=$Z/Preflop-Rechner-3
mkdir -p "$D" ../../out
x86_64-w64-mingw32-g++-posix -O3 -march=x86-64-v3 -std=c++17 -static -s -o "$D/preflop-rechner.exe" haupt.cpp
cp "Preflop rechnen.bat" LIESMICH.txt "$D/"
rm -f "$O"; (cd "$Z" && python3 -m zipfile -c "$O" Preflop-Rechner-3); rm -rf "$Z"
