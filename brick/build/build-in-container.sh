#!/bin/sh
# Runs inside the build container. /work is the mounted brick/ folder.
set -eu
TAG="${QJS_TAG:-v0.17.0}"
if [ ! -f /src/qjs/build/libqjs.a ] || [ "$(cat /src/qjs/TAG 2>/dev/null)" != "$TAG" ]; then
  rm -rf /src/qjs
  git clone -q --depth 1 --branch "$TAG" https://github.com/quickjs-ng/quickjs /src/qjs
  echo "$TAG" > /src/qjs/TAG
  cmake -S /src/qjs -B /src/qjs/build -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 \
    -DCMAKE_C_COMPILER=aarch64-linux-gnu-gcc -DCMAKE_BUILD_TYPE=Release -DQJS_BUILD_LIBC=ON >/dev/null
  cmake --build /src/qjs/build --target qjs -j"$(nproc)" >/dev/null
fi
mkdir -p /work/out
aarch64-linux-gnu-gcc -O2 -march=armv8-a -Wall -D_GNU_SOURCE -DQJS_BUILD_LIBC \
  -I/src/qjs -I/usr/include/aarch64-linux-gnu \
  -o /work/out/paramyth /work/host/main.c /src/qjs/build/libqjs.a \
  -L/usr/lib/aarch64-linux-gnu -lSDL2 -lz -lm -ldl -lpthread
echo "$TAG" > /work/out/QJS_TAG
python3 /work/build/bake-fonts.py /work/fonts
cp /usr/share/doc/fonts-dejavu-core/copyright /work/fonts/DEJAVU-LICENSE.txt   # the licence travels with the fonts
aarch64-linux-gnu-objdump -T /work/out/paramyth | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -1
