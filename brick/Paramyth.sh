#!/bin/sh
# PORTMASTER: paramyth.zip, Paramyth.sh
# Paramyth for the TrimUI Brick (Knulli). The game is brick/main.js, run by the
# host in this folder; saves live in /userdata/system/configs/paramyth/.
# exec, so EmulationStation's quit signal reaches the game, which saves and leaves.
DIR="$(cd "$(dirname "$0")/paramyth" && pwd)"
LOG="$DIR/paramyth.log"
cd "$DIR" || exit 1
echo "launch $(date)" > "$LOG"; sync
exec ./paramyth brick/main.js >> "$LOG" 2>&1
