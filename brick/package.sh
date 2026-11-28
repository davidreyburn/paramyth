#!/bin/sh
# Builds dist/paramyth.zip in PortMaster's format: Paramyth.sh + paramyth/,
# with port.json, gameinfo.xml and a screenshot. Install it on a Brick with
#   cd /userdata/system/.local/share/PortMaster && ./harbourmaster install /tmp/paramyth.zip
# or unzip it into /userdata/roms/ports/. Every gate runs first.
#
# The zip carries the licensed tileset's sheets unmodified (NOTICE): keep it
# to installs, not a public download, until that is settled.
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"
# Every gate first. ALLOW_FAILING=1 builds anyway, and says what failed.
if ! GATES=$(./check.sh --fast 2>&1); then
  if [ "${ALLOW_FAILING:-}" = 1 ]; then echo "building with failing gates:"; echo "$GATES" | grep FAIL
  else echo "a gate failed (ALLOW_FAILING=1 to build anyway):"; echo "$GATES" | grep FAIL; exit 1; fi
fi
node brick/port/screenshot.mjs >/dev/null
VERSION=$(node -e "import('./core/version.js').then((m) => console.log(m.VERSION))")
rm -rf dist && mkdir -p dist
node brick/build/stage.mjs dist/pkg >/dev/null
(cd dist/pkg && zip -qr ../paramyth.zip . -x '*.DS_Store')
rm -rf dist/pkg
echo "dist/paramyth.zip  Paramyth $VERSION, PortMaster format ($(du -h dist/paramyth.zip | cut -f1))"
