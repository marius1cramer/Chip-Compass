#!/bin/bash
# Baut out/chip-compass-icm-rechnen.zip (alle Situationen der App) und out/chip-compass-turnier-rechnen.zip (ein eigenes Turnier aus turnier.txt).
# Aufruf: packen.sh <node.exe für Windows, von nodejs.org>
set -e
cd "$(dirname "$0")/../.."
R=werkzeuge/pc-rechnen; mkdir -p out
packe() {   # Name des Zips, Ordner darin, Dateien für den Nutzer …
  local Z T O=$PWD/out/$1 D=$2; Z=$(mktemp -d); T="$Z/$D/dateien"; shift 2
  mkdir -p "$T/web" "$T/werkzeuge"
  cp -r web/js web/data web/index.html "$T/web/"
  cp -r werkzeuge/app.js werkzeuge/icm werkzeuge/charts "$T/werkzeuge/"
  mkdir "$T/$R"; cp $R/*.js "$T/$R/"; rm -f "$T"/werkzeuge/icm/teil*.json
  for f in "$@"; do cp "$R/$f" "$Z/$D/"; done
  cp "$NODE" "$T/node.exe"
  rm -f "$O"; (cd "$Z" && python3 -m zipfile -c "$O" "$D"); rm -rf "$Z"
}
NODE=$1
packe chip-compass-icm-rechnen.zip Chip-Compass-ICM "ICM rechnen.bat"
packe chip-compass-turnier-rechnen.zip Chip-Compass-Turnier "Turnier rechnen.bat" turnier.txt
