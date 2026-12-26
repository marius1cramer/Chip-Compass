#!/bin/bash
# Baut out/chip-compass-test.zip: Test per Doppelklick auf dem Windows-PC. Vorher python3 build.py.
set -e
cd "$(dirname "$0")/../.."
Z=$(mktemp -d); T="$Z/Chip-Compass-Test"; mkdir -p "$T/dateien"
for t in grafikkarte icm_river dreiweg; do
  x86_64-w64-mingw32-g++-posix -O2 -march=x86-64-v2 -fopenmp -std=c++17 -static -Inative/core -Inative/core/gpu/vk tests/solver/$t.cpp native/core/*.cpp -o "$T/dateien/test-$t.exe" &
done
wait
cp native/build/chip-compass.exe werkzeuge/pc-test/test.ps1 tests/daten/icm_river.txt "$T/dateien/"
sed 's/$/\r/' "werkzeuge/pc-test/Test starten.bat" > "$T/Test starten.bat"
rm -f out/chip-compass-test.zip; O=$PWD/out/chip-compass-test.zip
(cd "$Z" && python3 -m zipfile -c "$O" Chip-Compass-Test)
rm -rf "$Z"
