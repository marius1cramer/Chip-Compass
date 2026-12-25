#!/bin/bash
# Misst die Szenarien aus daten/ mit dem Solver (Minuten bis Stunden).  Aufruf: messen.sh srp_bb_btn_100 p4_co_btn_50_f80 …
# Ablauf: node szenarien.js (oder szenarien_4bet.js) → messen.sh <Szenarien> → python3 tabelle.py → node ../charts/rechnen.js
set -e
cd "$(dirname "$0")"
N=../../native
mkdir -p $N/build
g++ -O3 -march=x86-64-v2 -fopenmp -std=c++17 -I$N/core -I$N/app messen.cpp $N/core/solver*.cpp -o $N/build/messen
for s in "$@"; do
  echo "== $s $(date +%H:%M:%S)"
  $N/build/messen "daten/$s.json" > "daten/out_$s.json.tmp" && mv "daten/out_$s.json.tmp" "daten/out_$s.json"
done
