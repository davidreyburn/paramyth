#!/bin/sh
# Installs the current tree on the Brick as the port "Paramyth": Paramyth.sh
# plus paramyth/ in /userdata/roms/ports/, staged by brick/build/stage.mjs
# exactly as the zip ships it. Needs brick/out/paramyth from build.sh.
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
STAGE="$(mktemp -d)/port"
node brick/build/stage.mjs "$STAGE"
"$BRICK_TOOL" run 'curl -s -m3 http://127.0.0.1:1234/runningGame' | grep -q 'NO GAME' \
  || { echo "something is running on the Brick: not deploying over it"; exit 3; }
PORT=/userdata/roms/ports
"$BRICK_TOOL" with sh -c "
cd '$STAGE' && COPYFILE_DISABLE=1 tar czf - --no-xattrs paramyth \
 | \$BRICK_SSH \$BRICK 'cd $PORT && rm -rf paramyth/art && tar xzf - --no-same-owner'
\$BRICK_SCP '$STAGE/Paramyth.sh' \"\$BRICK:$PORT/Paramyth.sh\"
\$BRICK_SSH \$BRICK 'chmod +x $PORT/Paramyth.sh $PORT/paramyth/paramyth; curl -s -m5 http://127.0.0.1:1234/reloadgames >/dev/null'"
# Flush the card HERE, in its own short connection, so the launcher's sync has
# nothing left to do. A launch straight after an install once stalled the
# Brick in that sync (2026-11-28: empty log, SSH hung, restart needed).
"$BRICK_TOOL" run 'a=$(date +%s); sync; echo "card flushed in $(( $(date +%s) - a )) s"'
rm -rf "$(dirname "$STAGE")"
echo "installed: Ports > Paramyth (wait a few seconds before launching)"
