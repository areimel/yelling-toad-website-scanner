# TODO

What is left after the first demo (phases P0 to P5 of `docs/PRD.md`). Known limits are listed in `CLAUDE.md` ("Known gaps"); the ones worth doing next are here.

## Try by hand (never exercised by a person)

- [ ] Crawl a real public site of a few thousand pages, raw and rendered, and work through the PRD's "Success criteria for the demo"
- [ ] Export CSV through the real save dialog (the e2e test stubs it), then open the file in a spreadsheet
- [ ] Tray status text while a crawl runs, and the "Crawl finished" notification and its click-through
- [ ] Quit and close the window mid-crawl, then resume from the Crawls screen
- [ ] Keyboard-only use: grid selection and sort, tabs, the Issues panel, the palette, focus order
- [ ] Install the `.deb` (`pnpm dist`), then the `yelling-toad://` deep links
- [ ] Each theme variant on a real screen (Toad first); `pnpm theme:check` covers only the contrast numbers

## Performance and the grid

- [ ] Sorted paging and counts on large crawls: every page of rows runs its `COUNT(*)` and its sorted `OFFSET` query on main's thread, and `crawl:overview` counts every filter of every view. Measure on 250,000 URLs (spike S4 was never run as a bench) and add keyset paging, cached counts or a reader thread as needed
- [ ] Search is a `LIKE '%term%'` scan over the view's text columns; consider FTS5 for large crawls
- [ ] Inlinks are counted only by the end-of-crawl analysis, so they read 0 while a crawl runs and after a pause
- [ ] Column chooser (show, hide, reorder per view, persisted; CSV follows it)
- [ ] Persist the pane sizes (Issues width, detail height) and the column widths
- [ ] Keyboard sort and column resize in `DataGrid` (both are pointer-only now)
- [ ] Render concurrency: the pool is capped at two windows whatever the crawl concurrency; measure more windows
- [ ] Rendered mode re-reads each page twice (raw and rendered); consider skipping the render for pages whose raw HTML has no scripts

## Next phases (from `docs/PRD.md`, in its order)

- [ ] Column chooser and saved filters
- [ ] Crawl configuration profiles: include and exclude patterns, URL rewriting, cookies, authentication, custom headers, proxy, accepting invalid TLS for staging; credentials through `safeStorage`
- [ ] Windows and macOS builds, signing, an opt-in update check
- [ ] List mode, then XML sitemaps (audit and generate)
- [ ] Custom search and extraction, crawl comparison, structured data, near-duplicate content, SERP width checks, hreflang, reports, a headless CLI, visualisations, integrations, accessibility and spelling checks

## Release and housekeeping

- [x] Rebrand `website/` as Yelling Toad's public site (home, download, docs, contact; copy in `website/src/config/`)
- [ ] Deploy `website/` with the **Deploy website** workflow: Pages source, the Web3Forms secret, then run it (see `website/README.md`)
- [ ] Publish a release so the site's download links and installer work (the `v0.1.0` item above)
- [ ] Replace the placeholder icons in `build/` (`scripts/make-icons.mjs` generated them)
- [ ] Harden the packaged app with Electron fuses (`@electron/fuses`): it still accepts `--remote-debugging-port` and similar switches
- [ ] Release builds: cut `v0.1.0` with the `.deb` and `SHA256SUMS`, and run `pnpm dist:win` on Windows and `pnpm dist:mac` on a Mac
- [ ] Find out why a SIGTERM to the app has been seen to end in a segfault after the shutdown work
- [ ] Open questions for the owner are listed at the end of `docs/PRD.md` (licence, severity names, data export of crawls, and more)

## History blemish

The commit "Brand: rename the template to Yelling Toad" (`9882126`) sets the default theme to `toad`, one commit before "Theme: add Toad" (`dc6e060`) adds that theme. In between, `brand.defaultTheme` names a theme that does not exist; at that commit `defaultSettings()` falls back to Blueprint. Fix it only if the branch is rewritten before it is shared.
