#!/bin/sh
# Builds the Brick host on aleph (x86_64, Docker) and brings it back to brick/out/.
# Touches only ~/build/paramyth-brick on aleph, one image tag and one volume
# (the QuickJS build, kept so a rebuild of the host takes seconds).
set -eu
HERE="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE=build/paramyth-brick
ssh aleph "mkdir -p $REMOTE"
rsync -a --delete --exclude out "$HERE/" "aleph:$REMOTE/"
ssh aleph "cd $REMOTE && docker build -q -t paramyth-brick-build build/ >/dev/null && \
  docker run --rm -v paramyth-brick-src:/src -v \$PWD:/work paramyth-brick-build sh /work/build/build-in-container.sh"
mkdir -p "$HERE/out"
rsync -a "aleph:$REMOTE/out/" "$HERE/out/"
rsync -a "aleph:$REMOTE/fonts/" "$HERE/fonts/"          # baked in the container, committed
ls -l "$HERE/out"
