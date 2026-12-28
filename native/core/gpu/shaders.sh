#!/bin/bash
# Übersetzt die Rechenprogramme der Grafikkarte nach shaders.hpp (nur nötig, wenn shader/ geändert wurde; braucht glslc und spirv-tools)
set -e
cd "$(dirname "$0")"; T=$(mktemp -d)
echo "// erzeugt von shaders.sh" > shaders.hpp
for s in fwd own opp chance fold allin show avg best mean; do
  glslc -O --target-env=vulkan1.1 -I shader shader/$s.comp -o $T/$s.spv
  spirv-val --target-env vulkan1.1 $T/$s.spv
  { echo "alignas(4) static const unsigned char spv_$s[] = {"; od -An -v -tu1 $T/$s.spv | sed 's/\([0-9]\+\)/\1,/g'; echo "};"; } >> shaders.hpp
done
rm -r "$T"
