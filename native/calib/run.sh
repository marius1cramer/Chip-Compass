#!/bin/bash
cd /home/claude/pt/calib
for s in srp_bb_btn_100 p3_bb_btn_100 srp_lj_btn_100 p3_co_btn_100 srp_bb_btn_40; do
  [ -s out_$s.json ] && continue
  echo "== $s $(date +%H:%M:%S)" >> calib.log
  ../build/calib $s.json > out_$s.json.tmp 2>> calib.log && mv out_$s.json.tmp out_$s.json
done
echo "FERTIG $(date +%H:%M:%S)" >> calib.log
