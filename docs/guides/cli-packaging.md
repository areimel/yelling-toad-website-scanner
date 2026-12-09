# Packaging the CLI in the .deb

The command line tool is `dist-electron/cli.js`, a plain-Node bundle. The installed app ships it so that `yelling-toad-cli` works on a machine with no Node.

## Installed layout (Linux .deb)

```
/opt/Yelling Toad/yelling-toad                      the app's Electron binary
/opt/Yelling Toad/resources/app.asar                the app (main, preload, renderer)
/opt/Yelling Toad/resources/app.asar.unpacked/dist-electron/cli.js        the CLI (+ .map)
/opt/Yelling Toad/resources/app.asar.unpacked/dist-electron/crawlWorker.js
/opt/Yelling Toad/resources/yelling-toad-cli        POSIX sh wrapper (mode 755)
/usr/bin/yelling-toad-cli -> /opt/Yelling Toad/resources/yelling-toad-cli   (made by postinst)
```

The install folder has a space, so every path is quoted.

## How it fits together

- `electron-builder.yml`: `asarUnpack` lists `dist-electron/cli.js*` next to `crawlWorker.js*` (plain Node cannot read inside an asar); `extraResources` copies `build/yelling-toad-cli.sh` to `resources/yelling-toad-cli`; `deb.afterInstall` and `deb.afterRemove` point at `build/linux/*.tpl`.
- The wrapper finds the install folder from its own real path (`readlink -f`, so the `/usr/bin` link works) and runs `ELECTRON_RUN_AS_NODE=1 exec "<install>/yelling-toad" "<install>/resources/app.asar.unpacked/dist-electron/cli.js" "$@"`.
- `cli.js` starts the crawl worker from its own directory (`workerBundlePath(__dirname)`), which is already `app.asar.unpacked/dist-electron`, so the worker loads without any path rewriting.
- Rendered mode: `process.versions.electron` is set under run-as-node, so `resolveElectron` returns `process.execPath` (the app binary) and `crawlRunner` passes no app path; the binary then starts its own packaged app as the render host (`--render-host --headless`). The host is started with `ELECTRON_RUN_AS_NODE` removed from its environment.
- `build/linux/after-install.tpl` and `after-remove.tpl` are copies of electron-builder's default templates (`app-builder-lib/templates/linux/`, version 26.18) with one block added each: create or remove the `/usr/bin/yelling-toad-cli` link. Everything else (the `/usr/bin/yelling-toad` link, `chrome-sandbox` mode, mime and desktop databases, AppArmor profile) is unchanged. When electron-builder is upgraded, diff the copies against the new defaults and carry over any change.

## Known conflict: Electron fuses

CLAUDE.md lists hardening the packaged app with Electron fuses (and turning off Chromium switches). The `RunAsNode` fuse must stay on (the electron-builder default is on) or this wrapper stops working: with it off, `ELECTRON_RUN_AS_NODE` is ignored and the binary starts the GUI instead of the CLI. Likewise `--remote-debugging-port` style switches can be disabled with the `EnableNodeCliInspectArguments` fuse without touching the wrapper. Turning `RunAsNode` off means shipping a separate Node runtime for the CLI.

## Rendered mode from the package

Chromium's sandbox needs `chrome-sandbox` setuid root or unprivileged user namespaces; postinst sets that on a real install. A tree extracted with `dpkg-deb -x` has neither, so rendered mode there needs `YELLING_TOAD_NO_SANDBOX=1` (trusted sites only).

## Checking a build

`pnpm dist`, then `dpkg-deb -x release/yelling-toad_<version>_amd64.deb <dir>` and run `<dir>/opt/Yelling Toad/resources/yelling-toad-cli --version`, `help`, and a raw crawl of the fixture site with `--data-dir`. `dpkg-deb -e` shows the `postinst` and `postrm` scripts.
