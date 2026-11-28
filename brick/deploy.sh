#!/bin/sh
# Installs the current tree on the Brick as the port "Paramyth": Paramyth.sh
# plus paramyth/ in /userdata/roms/ports/. Needs brick/out/ from build.sh.
#
#   brick/deploy.sh            refuses if a game or port is running
#
# Reaches the device through the `brick` skill's script (BRICK_TOOL), which
# carries the address and the login. Saves are outside the port folder and
# are never touched.
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"
BRICK_TOOL="${BRICK_TOOL:-$HERE/skills/brick/scripts/brick}"
[ -x brick/out/paramyth ] && [ -d brick/fonts ] || { echo "no build: run brick/build/build.sh first"; exit 1; }
node brick/build/pack-art.mjs >/dev/null
"$BRICK_TOOL" run 'curl -s -m3 http://127.0.0.1:1234/runningGame' | grep -q 'NO GAME' \
  || { echo "something is running on the Brick: not deploying over it"; exit 3; }
PORT=/userdata/roms/ports
"$BRICK_TOOL" with sh -c "
COPYFILE_DISABLE=1 tar czf - --no-xattrs -s ',^brick/out/,,' -s ',^brick/fonts,fonts,' \
  brick/out/paramyth brick/out/art brick/fonts brick/main.js core sim systems render app/save.js \
  assets/sheets/drafts/actors-20.txt \
 | \$BRICK_SSH \$BRICK 'mkdir -p $PORT/paramyth && cd $PORT/paramyth && tar xzf - --no-same-owner && chmod +x paramyth'
\$BRICK_SCP brick/Paramyth.sh \"\$BRICK:$PORT/Paramyth.sh\"
\$BRICK_SSH \$BRICK 'chmod +x $PORT/Paramyth.sh; curl -s -m5 http://127.0.0.1:1234/reloadgames >/dev/null'"
# Flush the card HERE, in its own short connection, so the launcher's sync has
# nothing left to do. A launch straight after an install once stalled the
# Brick in that sync (2026-11-28: empty log, SSH hung, restart needed).
"$BRICK_TOOL" run 'a=$(date +%s); sync; echo "card flushed in $(( $(date +%s) - a )) s"'
echo "installed: Ports > Paramyth (wait a few seconds before launching)"
