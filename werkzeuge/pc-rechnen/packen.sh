#!/bin/bash
# Baut out/chip-compass-icm-rechnen.zip. Aufruf: packen.sh <node.exe für Windows, von nodejs.org>
set -e
cd "$(dirname "$0")/../.."
Z=$(mktemp -d); T="$Z/Chip-Compass-ICM/dateien"; mkdir -p "$T/web" "$T/werkzeuge"
cp -r web/js web/data web/index.html "$T/web/"
cp -r werkzeuge/app.js werkzeuge/icm werkzeuge/charts werkzeuge/pc-rechnen "$T/werkzeuge/"
rm -f "$T"/werkzeuge/icm/teil*.json; mv "$T/werkzeuge/pc-rechnen/ICM rechnen.bat" "$Z/Chip-Compass-ICM/"
cp "$1" "$T/node.exe"
mkdir -p out; O=$PWD/out/chip-compass-icm-rechnen.zip; rm -f "$O"
(cd "$Z" && python3 -m zipfile -c "$O" Chip-Compass-ICM)
rm -rf "$Z"
