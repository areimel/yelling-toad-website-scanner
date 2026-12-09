# App Template

Starter for desktop apps (Electron 45, React 19, TypeScript strict, Vite 8, esbuild for the main process, vitest, Playwright for the end-to-end tests, pnpm 11). It opens on a "sheet index" (the home menu) that links to eight small demo apps, each teaching one desktop skill: Notes, Tasks, Editor, Clipboard, Timer, System info, News, Player. Around them is shared plumbing: five themes (Blueprint, Graphite, Kraft, Gruvbox, Kojima), each in soft and hard contrast, light and dark, plus an accent override; typed IPC; a generic collection store with a JSON or a SQLite backend; a native menu generated from one command table; a tray, notifications, a command palette and a Settings sheet; and a dev-only styleguide of every token and component. The owner clones it to start new apps and to learn desktop development, so the code stays small and readable, and a demo is cut out by deleting its folder (see `docs/guides/remove-a-demo.md`). `website/` is a separate Astro product-site template (see [Website](#website)).

Terms: the **main process** is the Node side (`electron/`), which can touch files, the network and the OS. The **renderer** is the web page (`renderer/`), sandboxed and treated as untrusted. The **preload** script (`electron/preload.ts`) is the only bridge between them and exposes `window.app`. **IPC** is the message passing across that bridge.

Design: `docs/superpowers/specs/2026-11-17-app-template-design.md` (intent, decisions, non-goals). `docs/superpowers/plans/2026-11-17-foundation-contracts.md` is the build plan; its section 6 "As built" overrides the earlier sections, and the code overrides both. The port of the Project Ops improvements (data sources, themes, styleguide, testing) is in `docs/superpowers/specs/2026-12-07-project-ops-port-design.md`. Task guides: `docs/guides/`.

## Commands

```bash
pnpm dev            # vite (first free port from 5173, or from APP_DEV_PORT) + esbuild watch + Electron
pnpm typecheck      # renderer/shared/tests tsconfig, then the electron tsconfig
pnpm test           # vitest (pure logic only; no Electron, no DOM)
pnpm theme:check [id]   # contrast check of every theme variant, or one id (rules: renderer/theme/contrastRules.ts)
pnpm test:e2e       # Playwright on the built app, in a nested display; runs the JSON and SQLite backends (needs Xephyr or Xvfb)
pnpm build          # typecheck + renderer bundle (dist-renderer) + main bundle (dist-electron)
pnpm build:release  # as build, without the dev-only styleguide, then scripts/check-release.mjs fails if it leaked in
pnpm dist           # build:release + .deb in release/ (Linux x64)
pnpm dist:win       # build:release + NSIS installer (configured, never run; build it on Windows)
pnpm dist:mac       # build:release + dmg (configured, never run; build it on macOS)
node scripts/capture.mjs --out shot.png --seed   # screenshot in a nested display; see "Verifying without a person"
node scripts/make-icons.mjs   # regenerate the placeholder icons (needs ImageMagick `convert`)
```

Run `pnpm typecheck && pnpm test` before every commit and check the exit status itself: piping a gate through `tail` or `grep` hides a failure. CI (`.github/workflows/ci.yml`) runs the same two on pushes to `main` and on pull requests, and an e2e job under Xvfb. There is no lint or format script; follow the surrounding style (two spaces, double quotes, semicolons).

Website (its own checks; the root gates never see it, because the root `tsconfig.json` includes only `renderer`, `shared` and `tests`, and vitest only `tests/**/*.test.ts`):

```bash
pnpm --dir website install --frozen-lockfile
pnpm --dir website dev --background   # http://localhost:4321/electron-app-template/ ; dev status|logs|stop
pnpm --dir website check              # astro check
pnpm --dir website build              # website/dist
pnpm --dir website test:browser       # Playwright, two builds; own preview on :4321, or PREVIEW_PORT=4410
```

Build-script approval for dependencies lives in `pnpm-workspace.yaml` (`allowBuilds`).

## Layout

```
electron/                 main process (Node)
  main.ts window.ts menu.ts menuTemplate.ts   startup and lifecycle; window + close guard; native menu
                                              (menuTemplate.ts is pure: template and context checks)
  preload.ts              the bridge: window.app.{invoke,drop,on,platform,initialTheme}
  devCapture.ts           screenshot harness the capture CLI drives (not in packaged builds)
  ipc/                    handle.ts (handle, handleDrop, emit), validate.ts (v.* argument checks),
                          one register file per part: app data settings editor clipboard timer system news player; index.ts
  store/                  config.ts + configCore.ts (STORE_BACKEND: json or sqlite), backend.ts (the StoreBackend seam),
                          backends/json.ts, backends/sqlite.ts + sqliteImport.ts (the SQLite backend and the one-time JSON import),
                          sql/ (dbOpen, dbCore, tableDef, tableEngine, sqlIo, settingsRows, jsonImport; tables/ one TableDef per collection),
                          migrations/ (numbered SQL, tracked by user_version), jsonStore.ts (atomic JSON files),
                          collection.ts + collectionCore.ts (generic CRUD), settings.ts, windowState.ts + windowStateShape.ts,
                          bundle.ts + dataTransfer.ts (export/import/reset)
  features/               appProtocol.ts + appServe.ts (serve the built page), media.ts + mediaRange.ts (Player's file scheme),
                          net.ts + netCore.ts (allowlisted fetch), news.ts + newsModel.ts, timer.ts + timerModel.ts,
                          systemInfo.ts + systemModel.ts, files.ts + filesCore.ts (dialogs, handles), recents.ts + recentsShape.ts,
                          deepLink.ts + deepLinkParse.ts, tray.ts, notifications.ts, logger.ts, links.ts, powerSave.ts, assets.ts, home.ts
shared/                   code both sides import; never imports electron or React
  brand.ts                name, ids, links, default theme: the one rebrand file
  ipc/                    define.ts (invoke/drop/event), one channel file per part, index.ts (IPC map + types), bridge.ts (window.app type)
  collections/            base.ts, heal.ts, notes.ts tasks.ts snippets.ts, index.ts (COLLECTIONS)
  commands.ts             shell commands, key/accelerator helpers (formatKey, toAccelerator, hint), MenuContext
  settings.ts theme.ts csp.ts mediaTypes.ts superseded.ts
renderer/
  main.tsx index.html App.tsx   entry: fonts, theme CSS, initial theme, <AppShell/>
  shell/                  AppShell, Home (sheet index), Rail, TitleBar (with the header's Appearance menu), TitleBlock, CommandPalette,
                          ShortcutHelp, ErrorBoundary, ShellContext (hooks apps use), router.ts, handlerRegistry.ts, commandTable.ts,
                          paletteFilter.ts, useShellNav/useShellCommands/useShellEvents/useConfirm, shellModel.ts (pure), ipcSafe.ts
  apps/                   registry.ts (BASE_APPS, DEV_APPS), types.ts (AppDefinition), one folder per demo:
                          notes tasks editor clipboard timer system news player; styleguide (dev only)
  settings/               SettingsScreen, AppearanceSection, ThemeControls + themeControlsModel.ts (shared with the header menu),
                          DataSection, AboutSection
  theme/                  tokens.css, index.css, themes/{blueprint,graphite,kraft,gruvbox,kojima}.css (+ themes/README.md),
                          useTheme.ts, color.ts (contrast maths), contrastRules.ts and tokenList.ts (checked by pnpm theme:check)
  components/common/      Badge BarList BarStrip Button Card Checkbox Dialog Dropdown EmptyState Field FormDialog Icon IconButton Kbd
                          KeyValue Ledger List Panel Popover Readout SectionHead Segmented Slider Spinner SplitPane StatusDot
                          SuggestionList Switch TagInput TextArea TextField Toast Toolbar (fieldModel.ts, tagInputModel.ts: the pure parts)
  hooks/                  useCollection useSettings (useSettingsLoaded) useAppEvent useShortcuts useDismiss useFullscreen useLatest
  utils/                  changelog.ts and credits.ts (parse the bundled CHANGELOG.md and THIRD_PARTY_NOTICES.md), format, step, platform, errorMessage, cx
  styles/                 base, badges, cards, controls, fields, instruments, layout, overlays, slider (all token-based)
  types/build.d.ts        the build-time globals (__STYLEGUIDE__ and similar)
tests/                    vitest; tests/apps/ for demo logic, tests/main/ and tests/store/ for main-side pure code (the SQLite tests too)
e2e/                      Playwright: app.ts (fixtures: launch, backend, seeded profile, DEMOS), smoke, screens, persistence,
                          transfer and sqlite specs; playwright.config.ts at the root
scripts/                  dev.mjs, build-electron.mjs, make-icons.mjs, check-release.mjs (no styleguide in a release build),
                          theme-check.mjs (+ lib/themeCheckEntry.ts), capture.mjs (screenshot CLI) and capture-seed.mjs,
                          lib/display.mjs (the nested display: Xephyr, or Xvfb as a fallback), lib/seed.mjs (the demo profile)
build/                    icon.png, icons/<N>x<N>.png, tray.png (placeholders)
docs/guides/              task guides; docs/superpowers/: spec and plan
CHANGELOG.md THIRD_PARTY_NOTICES.md   both bundled into the app and parsed for Settings > About (formats below)
AGENTS.md TODO.md         short contributor guide; what is left to do
website/                  Astro 7 site template, own package.json and lockfile (config in src/config/)
.github/workflows/        ci.yml (typecheck + test, and an e2e job under Xvfb), website-pages.yml (manual Pages deploy)
```

## How it fits together

- **Page origin and CSP.** The packaged page is never loaded from `file://`. `electron/features/appProtocol.ts` registers a privileged scheme `app-template-app://renderer/` (`brand.scheme` + `-app`, `shared/csp.ts`) and `appServe.ts` answers it from `dist-renderer`, confined to that folder (realpath check, GET and HEAD only, `nosniff`). The one Content-Security-Policy (CSP, the browser rule for what a page may load) is built by `buildCsp()` and sent as a response header on HTML: everything from `'self'`, `connect-src 'none'` (the page cannot use the network), `media-src` the media scheme plus `blob:`, fonts from `'self'` only, no `data:` fonts. In dev (`VITE_DEV_SERVER_URL` set by `scripts/dev.mjs`) the page comes from Vite on `http://localhost:5173` and `applyDevCsp` adds the dev variant of the same policy (allows the HMR websocket and an inline script). Custom schemes are registered with `protocol.registerSchemesAsPrivileged` once, before app ready (`main.ts`).
- **Window.** `window.ts`: `contextIsolation`, `sandbox`, no `nodeIntegration`; shown on `ready-to-show` with the theme's background colour (no flash); size and position saved in `window-state.json` and fitted to the connected displays; `APP_WINDOW_BOUNDS=1280x800` (or `x,y,w,h`) overrides the saved bounds (the comment in `window.ts` says it is ignored when packaged, but the code does not check that). `lockDownSession` grants only the `fullscreen` permission; `lockDownContents` blocks navigation, new windows and webviews. A single-instance lock sends a second launch's arguments to the first window.
- **Close guard.** An app calls `useNavigationGuard(message)` while it has unsaved work. That sets main's guard (`window:set-guard`); a window close or quit then emits `window:close-requested`, the shell asks with `ConfirmDialog`, and `window:confirm-close` lets it through. A crashed or hung page drops the guard so it cannot trap the app. With the setting `closeToTray` on (default off) and a tray that exists, closing hides the window instead.
- **IPC.** Every channel is declared once in `shared/ipc/<part>.ts` as `"part:verb": invoke<[args], Result>()`, `drop<Result>()` (renderer passes `File`s) or `event<Payload>()` (main to renderer), and merged in `shared/ipc/index.ts` (`IPC`, plus the types `ArgsOf`, `ResultOf`, `PayloadOf`). The preload refuses any channel name or kind that is not in `IPC`. In main, `electron/ipc/<part>.ts` has a `register()` that calls `handle(channel, validator, fn)`, listed in `electron/ipc/index.ts`. `handle` accepts only the main window's top frame, validates every argument with `v.*` (`validate.ts`), logs, and rethrows as a plain `Error(message)`. `emit(channel, payload)` pushes to the page; the page listens with `useAppEvent`. Drops: the preload turns `File`s into paths (`webUtils.getPathForFile`), `handleDrop` rechecks them (at most 32, absolute, existing regular files). Channel names are `<part>:<verb-kebab>` (`tests/ipc.test.ts`); the `app` part also holds `menu:`, `window:`, `log:` and `links:`.
- **Collections and store backends.** A collection is a list of records. `shared/collections/<name>.ts` is a `CollectionSpec` (`name`, `version`, `max`, `heal`) listed in `COLLECTIONS`. Main's generic store (`store/collection.ts`) does list/create/update/remove/restore/reorder, assigns ids (16 hex) and timestamps, and pushes `data:changed`. `update(id, patch, { keepUpdatedAt: true })` is for bookkeeping writes that are not edits. Where the bytes live is one seam, `StoreBackend` (`store/backend.ts`): `backends/json.ts` (one JSON file per collection, the default) or `backends/sqlite.ts` (one database, real tables). `STORE_BACKEND` in `store/config.ts` picks one; `docs/guides/choose-a-data-source.md` covers the trade-off and the switch. The page uses `useCollection(name)`: the list changes only when that push arrives; mutations return promises. Records are addressed by id and every payload goes through the spec's `heal()`. Import is all or nothing: `applyCollections` (`store/bundle.ts`) puts back what it has replaced if a later step fails.
- **Settings and themes.** `shared/settings.ts` holds `lightTheme` and `darkTheme` (a theme for each mode), `mode` (`system`, `light`, `dark`), `lightContrast` and `darkContrast` (`soft` or `hard`), `accent`, `closeToTray` and `notifications`. `store/settings.ts` keeps them in main, `useSetting(key)` reads them in the page, and `settings:changed` pushes changes. A legacy single `theme` key fills whichever per-mode key the file does not set. `shared/theme.ts` lists `THEMES` (five) and `WINDOW_BG`. Each theme is one CSS file in `renderer/theme/themes/` with the base tokens (`tokenList.ts`) for light and dark, soft and hard. `useTheme` sets `data-theme`, `data-mode` and the contrast on `<html>` once `useSettingsLoaded` says the saved settings are in, so the page does not paint the wrong theme. Main passes the variant to the preload as `--app-theme=<theme>:<mode>:<contrast>` so the first paint is right. Mode `system` follows the OS through `nativeTheme`. The accent override recomputes `--accent-ink` and `--accent-text` for contrast. Settings > Appearance and the header's Appearance menu both use `ThemeControls`.
- **Commands.** One table: `SHELL_COMMANDS` and `goCommands()` in `shared/commands.ts`, plus each app's `commands` in its `AppDefinition`. A command has `keys` (plain keys the page handles, shown in the menu as display-only) and/or `accelerator` (handled by the native menu, which sends `menu:command`). The same table drives the shortcut dispatcher (`useShortcuts`), the native menu (`menuTemplate.ts`; the page sends the active app's commands in `menu:set-context` and main validates them), tooltips (`hint()`), the palette and the `?` help. Handlers are registered with `useCommandHandlers` while an app is mounted; the palette lists only commands that have a handler. An accelerator-only command is reachable only through the menu or the palette.
- **Shell and registry.** `renderer/apps/registry.ts` is the only list of demos: `BASE_APPS` (every build) and `DEV_APPS` (the styleguide, added only when `__STYLEGUIDE__` is on). Array order is the sheet number, the `Ctrl/Cmd+1..9` order (first nine) and the Go menu; dev apps come last, so the numbers of the others never move. Each demo is lazy loaded behind an `ErrorBoundary`. `router.ts` is a reducer over `home | settings | app(appId, recordId)`; an unknown app id goes home. Apps reach the shell through `ShellContext` hooks: `useShell` (navigate, toast, confirm, hint), `useTitleInfo` (count and save state in the title block), `useCommandHandlers`, `useNavigationGuard`.
- **Styleguide.** `renderer/apps/styleguide/` shows every token and every common component, in light and dark, from `entries/` (one sheet per file in `renderer/components/common/`). `tests/styleguideCoverage.test.ts` fails when a component has no sheet. `vite.config.ts` sets `__STYLEGUIDE__` to false for `--mode release`, and `scripts/check-release.mjs` fails the release build if styleguide code reached `dist-renderer`. `docs/guides/styleguide.md` is the task guide.
- **Deep links.** `app-template://home`, `://settings`, `://open/<appId>[/<recordId>]` (`deepLinkParse.ts`, strict). A text file (`.md`, `.markdown`, `.txt`) on the command line is queued for the Editor. Links that arrive before the page says `app:ready` wait in a queue. `app.setAsDefaultProtocolClient` runs only when packaged.
- **Demos.** Notes: a collection, search, 500 ms debounced autosave. Tasks: a collection, filters, reorder, undo from a toast. Editor: open/save dialogs, recents, drop, unsaved-changes guard, Markdown preview with `markdown-it` (HTML disabled); the page holds opaque file ids, never paths. Clipboard: read and write the system clipboard through main, snippets in a collection. Timer: the state lives in main (`features/timer.ts`) so it survives leaving the sheet; it drives the tray text and a notification, and the page redraws from `endsAt`. System info: main samples every second only while the page is subscribed and the window is visible. News: Hacker News fetched by main, cached in `news-cache.json`, offline is a state not an error. Player: plays one chosen local file, native formats only.
- **Network through main.** `features/net.ts` `fetchJson` is the only way out: https, host in `NET_HOSTS` (`netCore.ts`), default port, no credentials, redirects refused, 2 MB cap, 10 s timeout, every failure a `NetError` with a fixed message. The page sends a story id, never a URL.
- **Media protocol.** `features/media.ts` serves exactly one file at a time at `app-template-media://file/<random token>` with byte-range support; the realpath and extension (`shared/mediaTypes.ts`) are checked when it is chosen. `media-src` in the CSP names that scheme.
- **Files.** Open and save dialogs run in main (`features/files.ts`). The page receives an opaque `fileId` and a display folder (`~/…/notes`), never an absolute path.

## Rules

- **One source of truth.** Brand in `shared/brand.ts` (`tests/brand.test.ts` checks `package.json` and `electron-builder.yml` against it). Channels in `shared/ipc/`. Commands in `shared/commands.ts` and the apps' `commands`; never hard-code a shortcut hint, use `hint()`. Colours, type, spacing, radii and layers in `renderer/theme/tokens.css` and the theme files. Collections in `shared/collections/`, and their tables in `electron/store/sql/tables/` when the SQLite backend is used.
- **Tokens only.** No raw hex or rgba outside `renderer/theme/`; use the semantic tokens (`--bg --surface --text --line --accent ...`). A theme change is checked with `pnpm theme:check`. Fonts are Barlow and Barlow Condensed from `@fontsource`, bundled, never from a CDN and never inlined as `data:` (the CSP has no `data:` in `font-src`; `vite.config.ts` stops Vite inlining font files).
- **Common components first.** Reuse `renderer/components/common/*` and the existing hooks before writing a new one; the styleguide shows what exists (`docs/guides/styleguide.md`). Every common component has a styleguide sheet, or `tests/styleguideCoverage.test.ts` fails. Extract a shared piece at the third use, not before. Apps never build their own confirm dialog (`useShell().confirm`).
- **File size.** Keep files under about 300 lines; split by responsibility.
- **Pure logic in tested modules.** Anything with branching goes in a pure module (`*Model.ts`, `*Core.ts`, `*Shape.ts`) with a test in `tests/`; hooks and components stay thin. Main files that import `electron` keep their pure part in a sibling so vitest can load it. The same goes for `electron/store/sql/`, which takes a `DatabaseSync` and never imports electron.
- **Layering.** `shared/` imports neither `electron` nor React. `electron/` never imports from `renderer/`. A demo's code is in `renderer/apps/<id>/` and, if it needs main, in `shared/ipc/<id>.ts`, `electron/ipc/<id>.ts` and `electron/features/<id>*.ts`.
- **New IPC** goes `shared/ipc/` then `electron/ipc/` (handler plus validators) and is typed on both sides by the same declaration. Never add a channel that takes a path, a URL or a command from the page.
- **Styling.** Sentence-case copy; 2 px radii; motion only in answer to an action and not under `prefers-reduced-motion`; visible keyboard focus. App CSS classes start with the app id (`notes-`, `timer-`).

## Security model

The renderer is sandboxed with context isolation and is treated as untrusted. Main validates everything it receives.

- **Sender:** only the main window's top frame can call a handler.
- **Arguments:** every `handle` has a validator (`v.string`, `v.int`, `v.oneOf`, `v.object`, `v.recordId`, `v.collection`, ...); anything unexpected is refused with `Invalid argument #n: expected ...`.
- **Paths:** the page never supplies a path. Files come from dialogs in main, from real drops resolved in the preload, or from the launch command line. Main hands out opaque ids and checks size and extension.
- **Collections:** addressed by an allowlisted name (`COLLECTIONS`), records by id, payloads through `heal()`. SQL is never built from page input: the table names come from `TABLE_DEFS`, and values go in as parameters.
- **Network:** only main, only `NET_HOSTS`, https only. The page's CSP has `connect-src 'none'` when packaged.
- **Media:** one file at a time, random token, extension check, realpath.
- **External links:** `links:open` takes a key of `brand.links`; News opens a story by id: main looks the URL up in its own cache and opens it only if it is https (`openExternalHttps`).
- **Menu:** the page's menu context is cut down by `sanitizeMenuContext` (id pattern, label length, counts, accelerator shape).
- **Session:** no permission but `fullscreen`; no navigation, popups or webviews.
- **Logging:** `log:write` is capped (2000 characters, 20 per minute) and line breaks are stripped.
- **System info** sends no host name, user name, paths or addresses.
- **Capture display:** the nested X server admits only clients holding an owner-only cookie (no `-ac`), so other local users cannot draw on or read it.

## Concurrency rules

- Replaced requests are "superseded", not queued: a stale request throws `supersededError()` (`shared/superseded.ts`, marker `APP_SUPERSEDED`); callers treat `isSuperseded(e)` as "ignore silently" (no toast, no state change). News does this with a counter (`latest` in `features/news.ts`). After any `await` in main, re-check the counter before touching module state.
- In the page only the latest request may set state (check a request counter or an `alive` flag in the effect cleanup).
- Kill or clear whatever you supersede: timers (`shutdownTimer`), the served media file (`clearServed`), the power-save blocker (`setPreventSleep(false)`), the store (`backend.close()`); these run from the real shutdown path in `main.ts`, not from `before-quit`, which an unsaved-changes guard can cancel.
- A dialog or `await` in a main handler can outlive the window: check `getWindow()` afterwards (`editor:save-as`, `data:import`).

## Stored data

Where collections and settings live is one constant: `STORE_BACKEND` in `electron/store/config.ts`, `json` by default. Both backends use Electron's `userData` folder (Settings > Data > Show data folder opens it). File names match `^[a-z0-9-]+\.json$` (`store/jsonStore.ts`). Writes are atomic (temp file then rename) and a failed write is reported, not swallowed. `docs/guides/choose-a-data-source.md` explains the switch and what happens to existing data.

| Data | JSON backend (default) | SQLite backend (`<packageName>.db`) |
| --- | --- | --- |
| settings | `settings.json` `{version, values}` (`store/settings.ts`) | `settings` table, one row per key, the value as JSON; `meta.settings_version` |
| notes, tasks, snippets | `notes.json` `tasks.json` `snippets.json`, each `{version, items}` (the collection store) | one table each, one row per record: `id`, `created_at`, `updated_at`, `position` and the spec's columns (`sql/tables/`) |
| other collections | `<name>.json` | a table: `TableDef`, a migration in `migrations/`, an entry in `IMPORT_ORDER` |
| migration level, JSON-import markers | none | `PRAGMA user_version` (the migrations), `meta` (`json:<name>` markers) |

The database file is `electron-app-template.db` with its `-wal` and `-shm` files, in WAL mode with foreign keys on. Either backend, these stay JSON:

| File | Shape | Written by |
| --- | --- | --- |
| `window-state.json` | `{bounds, maximized}` | `store/windowState.ts` |
| `recents.json` | list of recent Editor files | `features/recents.ts` |
| `news-cache.json` | `{version, feeds}` | `features/news.ts` |
| `logs/main.log` | text; at 1 MB it moves to `main.old.log` | `features/logger.ts` |

- Every read goes through a `heal()` that takes `unknown`, so a hand-edited or stale file never crashes the app.
- **JSON files:** a file that is not valid JSON or not the expected envelope is "damaged". It is moved aside to `<name>.json.unreadable-<timestamp>` before the first write and the app carries on empty (or with defaults), so nothing is destroyed. A file whose `version` is higher than the code's is "newer": reads give an error (`These notes were saved by a newer version of the app`) or defaults, the file is never touched. Bump `version` in the spec only with a migration in `heal()`.
- **SQLite database:** a file that SQLite cannot read (or that fails `quick_check`) is moved aside with its `-wal` and `-shm` as `electron-app-template.db.unreadable-<timestamp>`, and the app starts empty. A database with a higher `user_version` than the code knows opens read-only: reads work, writes are refused with the newer-version error. A write of a collection is one transaction over the rows that changed.
- **First open of the database:** the JSON files are imported once, in one transaction, parents first (`IMPORT_ORDER`); a `meta` marker stops a second import. After the commit each imported file is renamed to `<name>.json.migrated-<timestamp>`, and a damaged one to `.unreadable-<timestamp>`. A file from a newer version is left in place and its collection is read-only. If the import fails, it rolls back and is tried again on the next launch.
- **window-state, recents, news-cache:** a bad file reads as defaults and is overwritten on the next save.
- **Export/import** (`store/bundle.ts`): `{format: <packageName>, version: 1, exportedAt, settings, collections}`, the same with either backend; import replaces only the collections and settings the file contains and heals them.

## Verifying without a person

Use `scripts/capture.mjs`. It runs the built app in a nested X display, so test windows do not open on your desktop and do not take focus. Build first (`pnpm exec vite build --configLoader runner && pnpm build:electron`; no dev server needed), then:

```bash
node scripts/capture.mjs --out shot.png --seed --delay 4000 --link app-template://open/notes --eval 'document.title'
node scripts/capture.mjs --stop        # shut the nested display down
```

- Profile: `--seed` (default) seeds a demo profile (`scripts/lib/seed.mjs`), `--seed-light` seeds it in light mode, `--empty` starts with no data, `--profile <dir>` uses a directory you own. `node scripts/capture-seed.mjs <dir> [--light]` writes the seed on its own.
- `--link` opens a deep link (or a `.md` file path) at start. `--eval <js>` runs an expression in the page before the screenshot and waits for its promise. `--keys /,Down` sends keys one second after load. `--size` is the content size and may not exceed the nested screen.
- The nested display is Xephyr when it is installed (a window on your desktop, display `:77`, screen `APP_CAPTURE_SCREEN`, default 1680x1000). It falls back to Xvfb (no window) when Xephyr is missing, when `APP_CAPTURE_XVFB=1`, or when `CI` is set. One capture runs at a time: a lock makes concurrent callers wait. Check the PNG; the compositor may not honour `--size`.
- `pnpm test:e2e` uses the same display and the same seed helpers. Its fixtures (`e2e/app.ts`) pass `APP_STORE_BACKEND` to choose the backend.

The variables below are what the harness reads. `scripts/capture.mjs` sets them for you; use them directly only when you run Electron yourself (on your own display, so prefer the CLI):

| Variable | Meaning |
| --- | --- |
| `APP_CAPTURE=<png>` | turn capture on; write the screenshot there |
| `APP_CAPTURE_DELAY=3000` | ms before the screenshot (at least enough for the keys) |
| `APP_CAPTURE_SIZE=1280x800` | content size (check the PNG; the compositor may not honour it) |
| `APP_CAPTURE_KEYS=a,Down` | keys to press, comma separated, one second after load, 400 ms apart |
| `APP_CAPTURE_EVAL=<js>` | expression run in the page before the screenshot; logged as `[eval] ...` |
| `APP_CAPTURE_SCREEN`, `APP_CAPTURE_DISPLAY`, `APP_CAPTURE_XVFB=1` | the nested display's size, number, and whether to use Xvfb (used by the CLI) |
| `APP_WINDOW_BOUNDS`, `APP_LOG_LEVEL` (`warn`, `error`) | window size override; log threshold |
| `APP_PLAYER_FILE=/path/clip.mp4` | dev stand-in for the Player's open dialog (same checks) |
| `APP_STORE_BACKEND=json\|sqlite` | dev only (ignored when packaged): overrides `STORE_BACKEND` for one run |

```bash
pnpm exec vite build --configLoader runner && pnpm build:electron     # no dev server, so port 5173 is not needed
S=$(mktemp -d)                                                        # throwaway profile
echo '{"version":1,"items":[{"id":"0123456789abcdef","title":"Seeded","body":"Hi","pinned":false,"createdAt":1,"updatedAt":1}]}' > $S/notes.json
APP_CAPTURE=$S/out.png APP_CAPTURE_SIZE=1280x800 APP_CAPTURE_DELAY=4000 \
APP_CAPTURE_EVAL='document.title' \
  pnpm exec electron --no-sandbox --user-data-dir=$S . app-template://open/notes
```

- Always pass `--user-data-dir` in direct runs: it keeps your real data out of the capture, and the single-instance lock is per profile, so a capture still runs while a dev copy is open. Seed a profile by writing `notes.json`, `tasks.json`, `snippets.json` or `settings.json` there before launching (shapes above; ids are 16 hex characters). A SQLite profile imports those files on first open.
- A deep link or a `.md` file as the last argument opens that sheet or the Editor. `pnpm dev` takes the first free port from 5173 (or `APP_DEV_PORT`), so it runs beside other projects; building first and running `electron .` avoids the dev server.
- `--no-sandbox` is needed in dev on Linux because the npm-installed `chrome-sandbox` is not setuid root; `pnpm dev` adds it when needed. The packaged `.deb` is meant to run sandboxed.
- Keys are sent as Electron key codes: single characters (`n`, `?`, `shift+/`) work; check others (`Down`, `Tab`, `Return`) against the result. Shortcuts are ignored while a text field has focus.
- Light/dark and themes: the window follows the OS in `system` mode; set them by seeding `settings.json` with `{"version":1,"values":{"lightTheme":"kraft","darkTheme":"kraft","mode":"dark","darkContrast":"soft"}}`. Old single-`theme` files still load.
- The capture ends with `app.exit(0)`, which skips quit guards, so an unsaved Editor cannot hang it.

## Adding an app

Full steps: `docs/guides/add-an-app.md`. In short: a folder `renderer/apps/<id>/` with `index.ts` (an `AppDefinition`: `id`, `name`, `icon`, `summary`, lazy `component`, optional `commands`), a default-exported `<Id>App.tsx`, CSS with the id as prefix and a pure model with a test; an icon path in `components/common/Icon.tsx`; one import and one entry in `BASE_APPS` in `renderer/apps/registry.ts` (`DEV_APPS` is for dev-only sheets); update the expected list in `tests/registry.test.ts`. A new common component needs a styleguide sheet (`docs/guides/styleguide.md`). Needs saved records: add a collection (`docs/guides/add-a-stored-collection.md`); under the SQLite backend that also needs a `TableDef` in `electron/store/sql/tables/`, a new migration, and an `IMPORT_ORDER` entry. Needs main: add channels (`docs/guides/add-an-ipc-channel.md`).

## Removing a demo

`docs/guides/remove-a-demo.md` has a checklist per demo. The registry line is the visible part; main-backed demos (Editor, Clipboard, Timer, System info, News, Player) also have IPC, feature files and index lines, and a few shared files mention them (`electron/features/files.ts` names the Editor, `store/dataTransfer.ts` imports News and Recents, `tests/registry.test.ts` lists the `BASE_APPS`). The e2e suite names the demos in `DEMOS` (`e2e/app.ts`). A removed collection also loses its `TableDef` and its `IMPORT_ORDER` line; its table stays in the shipped migration.

## Website

`website/` is a rebrandable Astro site for the app. `website/README.md` is its guide; `website/AGENTS.md` is Astro boilerplate.

- **Separate project.** Own pnpm workspace and lockfile: `pnpm --dir website ...`; never add site dependencies to the root or app dependencies to the site.
- **Config, not pages.** Product facts, deploy defaults, copy and form text live in `website/src/config/` (`product.ts`, `deploy.ts`, `site.ts`, `content.ts`, `forms.ts`, `pages/*.ts`). The installer script served at `<base>/install.sh` is generated from that config (`src/pages/install.sh.ts`), not hand-written.
- **Base path.** The site is served under `SITE_BASE` (default `/electron-app-template`, from `deploy.ts`); every link and asset goes through `url()` in `src/config/site.ts`. `SITE_URL` is the origin only.
- **Forms.** Web3Forms with `PUBLIC_WEB3FORMS_ACCESS_KEY`, a public key by design (it ends up in the HTML). Env only (`website/.env`, gitignored). No key means the forms render as unavailable, and that path is tested. Signup requires consent.
- **Tests.** `test:browser` builds twice (dummy key with mocked submissions, then no key), uses port 4321 or `PREVIEW_PORT`, and leaves `dist` built without the dummy key.
- **Fonts** use the same bundled `@fontsource` packages, no CDN. Screenshots come from the capture harness (`website/public/images/README.md`).

### Deploy

Live at https://areimel.github.io/electron-app-template/ (GitHub Pages, source "GitHub Actions"). Deploys happen only through a manual run of `.github/workflows/website-pages.yml` ("Deploy website"): pushes and local work never deploy.

```bash
pnpm --dir website check && pnpm --dir website build      # local gate first
gh workflow run website-pages.yml --ref main              # deploys what is pushed to main, not the working tree
gh run list --workflow website-pages.yml -L1              # get the run id
gh run watch <id> --exit-status                           # build (install, astro check, build) then deploy
curl -sI https://areimel.github.io/electron-app-template/ # expect 200
```

- **Repo settings** (already set): Pages `build_type=workflow` (`gh api -X POST repos/areimel/electron-app-template/pages -f build_type=workflow` on a fresh repo), and the Actions secret `PUBLIC_WEB3FORMS_ACCESS_KEY` (`gh secret set`). The Actions variables `SITE_URL` and `SITE_BASE` are unset on purpose: empty values fall back to `deploy.ts`. Set them only when the site moves.
- **Releases feed the site.** The Download page and `install.sh` read the newest GitHub release and need two assets on it: `electron-app-template_<version>_amd64.deb` and `SHA256SUMS`. To cut one: `pnpm dist`, then `cd release && sha256sum electron-app-template_<version>_amd64.deb > SHA256SUMS`, then `gh release create v<version> release/<deb> release/SHA256SUMS --target main`. A release without `SHA256SUMS` breaks the installer. v0.1.0 is the first.
- **Browser tests may stall.** `test:browser` runs Playwright with 8 workers on system Chrome, and on this machine every test once timed out after about 3 minutes. If that happens, start `pnpm --dir website exec astro preview --port 4410 --host 127.0.0.1` and run `PREVIEW_PORT=4410 pnpm --dir website exec playwright test --workers 2`, once per build (with `PUBLIC_WEB3FORMS_ACCESS_KEY=test-access-key TEST_FORMS_UNCONFIGURED=0`, and with an empty key and `TEST_FORMS_UNCONFIGURED=1`).

## Known gaps

Never exercised by a person (tests and capture runs cover the logic and the first paint, not these):

- Tray icon and menu, tray status text from the Timer, native notifications and their click-through, close-to-tray.
- Real file dialogs (open, save, export, import), drag-and-drop from a file manager, quitting with unsaved Editor changes.
- Deep links and the `.md` file association on an installed `.deb` (the association ships commented out in `electron-builder.yml`).
- The installed `.deb`, and the Windows and macOS builds at all (targets are configured only).
- Clipboard on Wayland, fullscreen in the Player, theme following a live OS light/dark change, keyboard focus order.
- Real form delivery on the website (the live key is set, but no submission has been sent yet), and the installer script run end to end against a release.
- The SQLite backend on the real shutdown path: the store is closed in `shutdown()`, and the e2e persistence tests cover a relaunch, not a quit during a save. Switching an existing install back from SQLite to JSON is not run end to end.
- The Xvfb path of the capture display: it has run only in CI (`CI=1`, the e2e job), not on the machine that wrote it. Locally only Xephyr was used.

Checked once, by machine: `pnpm dist` built `release/electron-app-template_0.1.0_amd64.deb`, and the unpacked build started and rendered the sheet index from the private scheme. The `.deb` itself was not installed.

Not hardened: the packaged app still accepts Chromium switches such as `--remote-debugging-port` (Electron's default). Turn them off with Electron fuses (`@electron/fuses`) before shipping a real app.

Not built (outlines in `docs/guides/not-built.md`): auto-update, multiple windows, translations, code signing. PostgreSQL is not built either; its outline is in `docs/guides/choose-a-data-source.md`, and SQLite is built (see Stored data).

Placeholders to set: `brand.links.website` is `https://example.com/`, the repository URL is a guess, icons are generated placeholders.

## Commits

Small, descriptive checkpoints: imperative subject line, optionally prefixed with the area (`Main:`, `Store:`, `Shell:`, `Notes:`, `Site:`, `Docs:`), body listing what changed and why. One workstream per commit, and each commit should pass `pnpm typecheck && pnpm test` on its own.
