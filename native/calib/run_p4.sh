#!/bin/bash
cd /home/claude/pt/calib
for s in p4_co_btn_50 p4_co_btn_100 p4_btn_bb_100; do
  [ -s out_$s.json ] && continue
  echo "== $s $(date +%H:%M:%S)" >> calib_p4.log
  ../build/calib $s.json > out_$s.json.tmp 2>> calib_p4.log && mv out_$s.json.tmp out_$s.json
done
echo "FERTIG $(date +%H:%M:%S)" >> calib_p4.log
