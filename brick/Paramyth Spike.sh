#!/bin/sh
# The Brick spike's launcher. Temporary: removed from the Brick when the spike is done.
# exec, so EmulationStation's quit signal reaches the host and not this shell.
DIR="/userdata/roms/ports/paramyth-spike"
LOG="$DIR/spike.log"
cd "$DIR" || exit 1
echo "launch $(date)" > "$LOG"; sync
exec ./paramyth brick/spike.js >> "$LOG" 2>&1
