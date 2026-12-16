#!/bin/sh
# Runs the Yelling Toad command line tool with the app's own Electron binary acting as Node.
# Installed at <install dir>/resources/yelling-toad-cli; /usr/bin/yelling-toad-cli links to it.
# The install dir comes from this file's real path, so it works wherever the app is installed.
self=$(readlink -f -- "$0") || exit 127
res=$(dirname -- "$self")
dir=$(dirname -- "$res")
# The CLI quotes this name in its hints; `yelling-toad` alone would open the app.
YELLING_TOAD_BIN=yelling-toad-cli ELECTRON_RUN_AS_NODE=1 exec "$dir/yelling-toad" "$res/app.asar.unpacked/dist-electron/cli.js" "$@"
