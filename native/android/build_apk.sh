#!/bin/bash
# Baut chip-compass.apk (Android, ARM64) ohne Android-Studio.  Aufruf: build_apk.sh <Ziel.apk>  (über ../../build.py apk)
# Benötigt (Ubuntu 24.04): apt install aapt android-sdk-platform-23 dalvik-exchange apksigner zipalign default-jdk
#                          pip install ziglang cmake      (Zig = Cross-Compiler für aarch64-linux-musl)
# libomp.a (LLVM OpenMP für aarch64-musl) wird beim ersten Mal aus llvm-project/openmp gebaut, siehe unten.
set -e
A=$(cd "$(dirname "$0")" && pwd)
PT=$(cd "$A/.." && pwd)
W=${W:-$PT/build/android}           # Arbeitsordner (Zwischendateien; libomp dauert beim ersten Mal ~10 min)
OUT=$(realpath -m "${1:-$PT/build/chip-compass.apk}")
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
VERSION=$(grep -o 'VERSION = "[0-9]*"' "$PT/app/version.hpp" | grep -o '[0-9]*')
mkdir -p "$W/bin"
ZIG=$(python3 -c "import ziglang,os;print(os.path.dirname(ziglang.__file__))")/zig
for t in cc c++; do printf '#!/bin/sh\nexec %s %s -target aarch64-linux-musl "$@"\n' "$ZIG" $t > "$W/bin/a64-$t"; done
printf '#!/bin/sh\nexec %s ar "$@"\n' "$ZIG" > "$W/bin/a64-ar"; printf '#!/bin/sh\nexec %s ranlib "$@"\n' "$ZIG" > "$W/bin/a64-ranlib"
chmod +x "$W/bin/"*

# 1) OpenMP-Laufzeit (einmalig)
O="$W/omp-build/openmp/runtime/src"
if [ ! -f "$O/libomp.a" ]; then
  [ -d "$W/llvm" ] || { git clone -q --depth 1 --filter=blob:none --sparse https://github.com/llvm/llvm-project "$W/llvm"; (cd "$W/llvm" && git sparse-checkout set openmp cmake runtimes third-party llvm/cmake/modules llvm/utils/llvm-lit); }
  rm -rf "$W/omp-build"; mkdir -p "$W/omp-build"; cd "$W/omp-build"
  cmake -G Ninja "$W/llvm/runtimes" -DLLVM_ENABLE_RUNTIMES=openmp -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 \
    -DCMAKE_C_COMPILER="$W/bin/a64-cc" -DCMAKE_CXX_COMPILER="$W/bin/a64-c++" -DCMAKE_AR="$W/bin/a64-ar" -DCMAKE_RANLIB="$W/bin/a64-ranlib" -DCMAKE_ASM_COMPILER="$W/bin/a64-cc" \
    -DLIBOMP_ENABLE_SHARED=OFF -DOPENMP_ENABLE_LIBOMPTARGET=OFF -DLIBOMP_OMPT_SUPPORT=OFF -DCMAKE_BUILD_TYPE=Release -DLIBOMP_USE_HWLOC=OFF \
    -DOPENMP_ENABLE_OMPT_TOOLS=OFF -DLLVM_INCLUDE_TESTS=OFF -DOPENMP_ENABLE_TESTING=OFF -DLLVM_ENABLE_PER_TARGET_RUNTIME_DIR=OFF > /dev/null
  ninja omp > /dev/null
fi

# 2) Solver-Server für ARM64, statisch gegen musl gelinkt (läuft auf jedem 64-Bit-Android ab 7.0)
cd "$W"
[ -f sqlite3_a64.o ] || "$W/bin/a64-cc" -O2 -c "$PT/app/sqlite3.c" -o sqlite3_a64.o -DSQLITE_THREADSAFE=1 -DSQLITE_OMIT_LOAD_EXTENSION
mkdir -p obj
CPP=("$PT"/app/*.cpp "$PT"/core/solver*.cpp "$PT/build/ui_html.cpp")   # ohne Grafikkarte (core/gpu.cpp)
printf '%s\n' "${CPP[@]}" | xargs -P "$(nproc)" -I{} sh -c '"$0" -O3 -std=c++17 -fopenmp -I"$1" -I"$2" -w -c "$3" -o "obj/$(basename "$3" .cpp).o"' "$W/bin/a64-c++" "$O" "$PT/app" {}
OBJ=(); for f in "${CPP[@]}"; do OBJ+=("obj/$(basename "$f" .cpp).o"); done
"$W/bin/a64-c++" -O3 -fopenmp -static -Wl,-z,max-page-size=16384 -s -o libpokertrainer.so "${OBJ[@]}" sqlite3_a64.o "$O/libomp.a" -lpthread

# 3) Java-Teil
rm -rf "$W/apk" && mkdir -p "$W/apk/src" "$W/apk/classes" "$W/apk/lib/arm64-v8a"
cp -r "$A/src/." "$W/apk/src/"
find "$W/apk/src" -name '*.java' -exec sed -i "s/@VERSION@/$VERSION/g" {} +
sed "s/@VERSION@/$VERSION/g" "$A/AndroidManifest.xml" > "$W/apk/AndroidManifest.xml"
javac -nowarn -Xlint:-options --release 8 -cp "$JAR" -d "$W/apk/classes" $(find "$W/apk/src" -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output="$W/apk/classes.dex" "$W/apk/classes"

# 4) Paket bauen, ausrichten, signieren
cp "$W/libpokertrainer.so" "$W/apk/lib/arm64-v8a/"
cd "$W/apk"
ASSETS=(); [ -d "$A/assets" ] && ASSETS=(-A "$A/assets")   # mitgelieferte Spots (assets/spot-paket.db)
aapt package -f -M AndroidManifest.xml -S "$A/res" "${ASSETS[@]}" -I "$JAR" -F unsigned.apk
aapt add -f unsigned.apk classes.dex lib/arm64-v8a/libpokertrainer.so > /dev/null
zipalign -f -p 4 unsigned.apk aligned.apk
KS="$A/poker-trainer.keystore"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass pokertrainer -keypass pokertrainer -alias pt -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Chip Compass" > /dev/null 2>&1
apksigner sign --ks "$KS" --ks-pass pass:pokertrainer --key-pass pass:pokertrainer --ks-key-alias pt --min-sdk-version 24 --out "$OUT" aligned.apk
apksigner verify "$OUT"
rm -f "$OUT.idsig"
