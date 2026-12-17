#!/bin/bash
# Version 109b: tiefe 4-Bet-Pots (200 bb, SPR ~3,8 und ~4,85), 40 Flops
cd /home/claude/pt/calib
for s in p4_co_btn_200 p4_btn_bb_200; do
  echo "== $s $(date +%H:%M:%S)" >> calib_p4c.log
  ../build/calib ${s}_f40.json > out_${s}_f40.json.tmp 2>> calib_p4c.log && mv out_${s}_f40.json.tmp out_${s}_f40.json
done
echo "FERTIG $(date +%H:%M:%S)" >> calib_p4c.log
