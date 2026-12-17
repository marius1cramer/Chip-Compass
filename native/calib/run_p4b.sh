#!/bin/bash
cd /home/claude/pt/calib
for s in p4_co_btn_50 p4_co_btn_100 p4_btn_bb_100; do
  echo "== $s $(date +%H:%M:%S)" >> calib_p4b.log
  ../build/calib ${s}_f80.json > out_${s}_f80.json.tmp 2>> calib_p4b.log && mv out_${s}_f80.json.tmp out_${s}_f80.json
done
echo "FERTIG $(date +%H:%M:%S)" >> calib_p4b.log
