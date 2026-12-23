#!/bin/sh
# Local launcher for the Blood build of goldeneye-tracert.
# Rebuilds the release binary when any .blood source is newer than it.
set -eu
SCRIPT="$0"
while [ -L "$SCRIPT" ]; do
  LINK=$(readlink "$SCRIPT")
  case "$LINK" in
    /*) SCRIPT="$LINK" ;;
    *) SCRIPT="$(dirname "$SCRIPT")/$LINK" ;;
  esac
done
DIR=$(CDPATH= cd -- "$(dirname -- "$SCRIPT")" && pwd)
BIN="$DIR/.build/goldeneye"
if [ ! -x "$BIN" ] || [ -n "$(find "$DIR" -maxdepth 1 -name '*.blood' -newer "$BIN" -print -quit 2>/dev/null)" ]; then
  PATH="$HOME/.blood/bin:$PATH"
  export PATH
  (cd "$DIR" && blood build . -o .build/goldeneye --release >/dev/null)
fi
exec "$BIN" "$@"
