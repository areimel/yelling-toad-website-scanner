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

- The wrapper sets `YELLING_TOAD_BIN=yelling-toad-cli` so the tool's messages (usage, `Next:` and resume hints, error hints, help examples) quote the installed command name; `cli/bin.ts` accepts it only when it matches `^[a-z0-9][a-z0-9-]{0,40}$`, else the default `yelling-toad` is used.
- `electron-builder.yml`: `asarUnpack` lists `dist-electron/cli.js*` next to `crawlWorker.js*` (plain Node cannot read inside an asar); `extraResources` copies `build/yelling-toad-cli.sh` to `resources/yelling-toad-cli`; `deb.afterInstall` and `deb.afterRemove` point at `build/linux/*.tpl`.
- The wrapper finds the install folder from its own real path (`readlink -f`, so the `/usr/bin` link works) and runs `ELECTRON_RUN_AS_NODE=1 exec "<install>/yelling-toad" "<install>/resources/app.asar.unpacked/dist-electron/cli.js" "$@"`.
- `cli.js` starts the crawl worker from its own directory (`workerBundlePath(__dirname)`), which is already `app.asar.unpacked/dist-electron`, so the worker loads without any path rewriting.
- Rendered mode: `process.versions.electron` is set under run-as-node, so `resolveElectron` returns `process.execPath` (the app binary) and `crawlRunner` passes no app path; the binary then starts its own packaged app as the render host (`--render-host --headless`). The host is started with `ELECTRON_RUN_AS_NODE` removed from its environment.
- `build/linux/after-install.tpl` and `after-remove.tpl` are copies of electron-builder's default templates (`app-builder-lib/templates/linux/`, version 26.18) with one block added each: create or remove the `/usr/bin/yelling-toad-cli` link. Everything else (the `/usr/bin/yelling-toad` link, `chrome-sandbox` mode, mime and desktop databases, AppArmor profile) is unchanged. When electron-builder is upgraded, diff the copies against the new defaults and carry over any change.

## Electron fuses

`electron-builder.yml` has an `electronFuses` block; electron-builder flips the fuses in the packaged binary right before signing (it loads `@electron/fuses`, which it already depends on, so there is no extra dependency). What is set, and why:

| Fuse (key) | Value | Reason |
| --- | --- | --- |
| `runAsNode` | on | The CLI wrapper runs `cli.js` through the app's own binary with `ELECTRON_RUN_AS_NODE=1`. With the fuse off the variable is ignored and the binary starts the GUI instead of the CLI, so `yelling-toad-cli` would break. Turning it off would mean shipping a separate Node runtime. |
| `enableNodeCliInspectArguments` | off | `--inspect` and friends are ignored by the GUI process, and `SIGUSR1` no longer starts the main process inspector. Nothing in the app uses them. |
| `enableNodeOptionsEnvironmentVariable` | off | `NODE_OPTIONS` and `NODE_EXTRA_CA_CERTS` are ignored. Nothing relies on them: the crawl worker's 2 GB heap cap is set in code (`resourceLimits` in `crawlSession.ts`). |
| `enableCookieEncryption` | on | Cookies in the app's Chromium profile are encrypted at rest. The app stores none of its own; this only covers the render session (in memory) and Chromium's defaults. |
| `onlyLoadAppFromAsar` | on | The app is loaded from `resources/app.asar` only, never from an `app/` folder dropped beside it. `crawlWorker.js` and `cli.js` are in `app.asar.unpacked`, which is reached through the asar and is a separate thing; the worker and the CLI load them by plain path and are not affected. |
| `grantFileProtocolExtraPrivileges` | off | The page is served from `yelling-toad-app://`, never from `file://`. |
| `enableEmbeddedAsarIntegrityValidation` | left off (default) | Electron supports it on macOS and Windows only, not on Linux, so it would do nothing in the .deb. Revisit when the Windows and macOS builds are made. |
| `loadBrowserProcessSpecificV8Snapshot` | left off (default) | Needs a custom snapshot file; not used. |

Two things fuses do not cover:

- **Remote debugging.** `--remote-debugging-port` and its relatives are Chromium switches, not fuses. `electron/main.ts` calls `refuseDebugSwitches()` first; for a packaged build (`app.isPackaged`) any `--remote-debugging-*`, `--remote-allow-origins`, `--inspect*`, `--debugger`, `--debug-brk` or `--js-flags` argument prints a line to stderr and exits with code 2 before a window, lock or store exists. The decision is in `electron/switchGuardCore.ts` (tested in `tests/main/switchGuardCore.test.ts`). Dev, e2e and capture runs are unpackaged and are not affected. The render host and the wrapper never pass these switches.
- **The CLI path.** Because `runAsNode` stays on, the binary run as `ELECTRON_RUN_AS_NODE=1 yelling-toad-cli` is a Node runner: Node's own `--inspect` still works there (the Electron fuse does not apply to run-as-node mode), and `NODE_OPTIONS` is ignored. This needs the person to be running the CLI themselves; it is the same power as running any `node` script. The wrapper takes no switches of its own, so do not treat the CLI as a sandbox boundary.

`node_modules/.bin` has no `fuses` command; to read the state of a build use `node node_modules/.pnpm/@electron+fuses@*/node_modules/@electron/fuses/dist/bin.js read --app release/linux-unpacked/yelling-toad`, or `scripts/check-fuses.mjs`, which fails when a fuse is not as configured.

## Rendered mode from the package

Chromium's sandbox needs `chrome-sandbox` setuid root or unprivileged user namespaces; postinst sets that on a real install. A tree extracted with `dpkg-deb -x` has neither, so rendered mode there needs `YELLING_TOAD_NO_SANDBOX=1` (trusted sites only).

## Checking a build

`pnpm dist`, then `dpkg-deb -x release/yelling-toad_<version>_amd64.deb <dir>` and run `<dir>/opt/Yelling Toad/resources/yelling-toad-cli --version`, `help`, and a raw crawl of the fixture site with `--data-dir`; then `node scripts/check-fuses.mjs` for the fuse state. `dpkg-deb -e` shows the `postinst` and `postrm` scripts.
