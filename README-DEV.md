# Yelling Toad: developer notes

The technical side of Yelling Toad: building from source, how a crawl works, where data is stored, the command line tool, measured limits and how a release is made. For installing and using the app, see [README.md](README.md).

[CLAUDE.md](CLAUDE.md) is the full guide to the code (layout, how a crawl runs end to end, the rules, the security model, how to check changes without a person). This file is the short version for someone arriving at the repository.

## Stack

Electron 45, React 19, TypeScript (strict), Vite 8 for the page, esbuild for the main process, the crawl worker and the command line tool, `htmlparser2` for HTML, `node:sqlite` for storage, vitest and Playwright for tests, pnpm 11.

- The **main process** (`electron/`) owns the window, the data and the crawl's lifecycle.
- The **renderer** (`renderer/`) is a sandboxed page that reaches main only through a typed bridge (`electron/preload.ts`, channels declared in `shared/ipc/`). Its content security policy has `connect-src 'none'`: the page never touches the network.
- The **crawl worker** (`electron/engine/`) is a `worker_threads` Worker that fetches, parses and writes. It never imports Electron, so it also runs in-process under vitest and inside the command line tool.
- The **command line tool** (`cli/`) is plain Node and runs the same engine on the same data folder.

## Run from source

You need Linux, Node 24 and pnpm 11. The exact pnpm version is pinned in `package.json`; `corepack enable` provides it.

```bash
pnpm install
pnpm dev            # Vite, the main-process build in watch mode, and Electron
pnpm build          # type-check and build everything
pnpm dist           # build the .deb in release/ (Linux x64)
pnpm cli <args>     # the command line tool from a checkout (run pnpm build:electron first)
```

`pnpm dist:win` and `pnpm dist:mac` are configured but have never been run.

## Checks

```bash
pnpm typecheck && pnpm test     # before every commit; check the exit status of each
pnpm test:e2e                   # Playwright on the built app; needs Xephyr or Xvfb
pnpm theme:check                # contrast of every theme variant
```

- `pnpm test` covers pure logic, the engine in-process against a local fixture site, and SQL against temporary files. It needs neither Electron nor a DOM.
- `pnpm test:e2e` runs the built app in a nested X display, so no window opens on your desktop, and crawls the fixture site through the real app and the real command line tool.
- CI (`.github/workflows/ci.yml`) runs the typecheck, the unit tests and the e2e suite on pushes to `main` and `staging` and on pull requests. It skips changes that touch only `docs/`, `website/` or Markdown files.
- Branches: `main` changes only through a pull request from `staging`. Branch from `staging`, open the pull request against it (`gh pr create --base staging`; `staging` is the default branch), merge it into `staging`, and open a staging -> main pull request when a release is ready. The rules live in `.github/rulesets/` (see its README); the `source-is-staging` check (`.github/workflows/staging-gate.yml`), `check` and `e2e` must pass. Every push to `staging` builds the `.deb` (`.github/workflows/staging-build.yml`); download it from the run's Artifacts to try it before the release.
- `website/` is a separate pnpm project with its own checks: `pnpm --dir website check`, `build` and `test:browser`. It imports `shared/brand.ts`, `shared/crawl/` and `shared/format.ts`, so run its checks after changing those.
- `scripts/capture.mjs` takes a screenshot of the built app in the nested display, optionally after a crawl of the fixture site. The README's screenshots in `docs/screenshots/` were made with it.

## How a crawl works

1. **Start.** The page sends `crawl:start {url, mode}`. Main validates the address (`parseStartUrl` in `shared/crawl/startUrl.ts`: http and https only, no credentials, `https://` added when there is no scheme; localhost and private addresses are allowed on purpose), creates the crawl's record and starts the worker with the crawl file's path and the settings.
2. **Loop.** The worker takes queued URLs breadth first. A scheduler allows at most `concurrency` requests in flight (default 5) and applies the per-host delay: the larger of the configured delay (default 0) and the robots.txt Crawl-delay, capped at 10 s.
3. **One URL.** Internal URLs pass robots.txt (Allow, Disallow, `*` and `$` wildcards) and are fetched with Node's `fetch`, redirects handled by hand so each hop is recorded. HTML is parsed with a SAX parser into page facts; indexability and the per-page checks are decided at once. External URLs get one check only: HEAD, then GET when HEAD answers 405 or 501.
4. **What gets fetched.** Every link target gets a row. Pages are always fetched; PDFs, images, CSS, JavaScript, videos, fonts and typed extensions only when switched on (`shared/crawl/fetchTypes.ts`).
5. **Writes.** The worker is the only writer. It commits every 100 saved URLs or 250 ms and posts progress, which main throttles to four updates a second for the page.
6. **End.** When the queue is empty, an analysis pass in one transaction counts inlinks and builds the checks that need the whole crawl (duplicates, broken links, redirect chains and loops, broken canonicals). Stop runs the same analysis on what was crawled. Pause skips it and leaves the crawl resumable; so does a quit or a crash.

**Rendered mode.** The raw request always comes first, and status, headers and redirects come from it. For an internal HTML page that answered 2xx, the worker asks main to render it: main loads the page in one of at most two hidden, locked-down windows (sandboxed, no preload, every permission denied, downloads cancelled, navigation only to http and https), waits for the render wait (2 s by default) and reads the DOM. On the fixture site a rendered crawl took about 18 times as long as a raw one. It never scrolls or clicks.

The 40 checks, ten views and their columns are declared once in `shared/crawl/` (`issues.ts`, `views.ts`, `columns.ts`); the SQL for each lives in tables keyed by those ids, so a missing entry fails the typecheck. Adding a check, column or view is described in `CLAUDE.md`.

## Outputs

Sitemaps and reports are made from a finished crawl (`done` or `stopped`), by a build that runs in its own worker, so a large crawl does not block the window.

1. **Trigger.** The crawl manager's end listener queues a build when the crawl's config (a snapshot of the Output settings) asks for one; `outputs:make` queues one on demand. Builds run one at a time, first in, first out, in `outputWorker.js` (a `worker_threads` Worker, a fifth esbuild bundle under the same no-Electron guard as the crawl worker), killed after 10 minutes.
2. **Model.** `electron/features/outputs/outputModel.ts` reads the crawl file once into a report model and a sitemap model (SQL from constants in `outputSql.ts`; crawled text clipped in SQL). The types are in `shared/crawl/outputModel.ts`, so the page can use them too.
3. **Writers.** Pure functions turn the model into files: `sitemapXml.ts` (the search-engine set, one origin, split at 50,000 URLs or 50 MB), `sitemapText.ts` (Markdown tree, CSV, JSON) and `reportMd.ts`. Crawled text goes through `escape.ts`.
4. **PDF.** `reportHtml.ts` writes the report as escaped HTML with its fonts embedded. The app prints it in a hidden window of the render session (`printPdf.ts`, JavaScript off, every request but `data:` cancelled). The command line tool asks the render host for the same print.
5. **Manifest.** `outputs/<crawlId>/manifest.json` (`shared/crawl/outputManifest.ts`, `manifestStore.ts`) holds one entry per kind with its state (`pending`, `ready`, `partial`, `failed`). Entries are written `pending` when a build is requested, and any left pending are rebuilt at startup. Files are written atomically.

The Reports sheet reads all of this through `outputs:*` channels that take `(crawlId, outputId)`, never a path. The output files are not part of a data export; Reset and deleting a crawl remove them.

## Where data is stored

Everything is in Electron's `userData` folder (on Linux under `~/.config/`; Settings > Data > Show data folder opens it).

| Data | Where |
| --- | --- |
| Settings | `settings.json` |
| The list of crawls | `crawls.json` (a display cache; each crawl file is the truth) |
| Crawl results | `crawls/<crawlId>.db`, one SQLite file per crawl (WAL mode), readable with any SQLite tool |
| Job queue and schedules | `jobs.json`, `schedules.json` |
| Sitemaps and reports | `outputs/<crawlId>/`: `manifest.json` and the files (`sitemap.*`, `report.md`, `report.pdf`) |
| Log | `logs/main.log`, rotated at 1 MB |
| Locks | `app.lock` while the app runs, `crawl.lock` while a crawl runs (app or CLI) |

A crawl file has the tables `meta`, `urls`, `links`, `responses` and `issues`. Its schema is `CRAWL_MIGRATIONS` in `electron/engine/schema.ts`: append a version, never edit one that shipped.

Settings > Data exports and imports settings and schedules. Crawl files, the crawl list and the queue are not in the export. Imported schedules arrive switched off, so a file from elsewhere cannot start crawls.

## Command line tool

The `.deb` installs `yelling-toad-cli`, a wrapper that runs the bundled `cli.js` through the app's own binary, so it needs no separate Node install. From a checkout, use `pnpm cli`.

```bash
yelling-toad-cli crawl https://example.com --export site.csv
yelling-toad-cli crawl https://example.com --sitemap --report-md
yelling-toad-cli outputs <crawlId> --make --report-pdf   # sitemaps and reports for a saved crawl
yelling-toad-cli list
yelling-toad-cli schema     # every command, flag, error code and exit code, as JSON
```

- Results go to stdout, as JSON when stdout is not a terminal; progress, warnings and errors go to stderr.
- It shares the data folder with the app. While the app is open, commands that write (`crawl`, `resume`, `delete`) refuse to run; while the CLI crawls, the app refuses its own crawl actions.
- Rendered crawls start a hidden Electron process, the render host, on the headless display backend, so they work on a machine with no display.
- It knows nothing of the queue or schedules. It does make outputs, with the same builder as the app; `outputs --make` is refused while the app is open.

The full guide is [docs/guides/cli.md](docs/guides/cli.md); how it is packaged is in [docs/guides/cli-packaging.md](docs/guides/cli-packaging.md).

## Technical limits

- Raw mode uses Node's `fetch`: no proxy support, no HTTP/2, no option to accept invalid TLS certificates, no cookies, login or custom headers.
- Inlinks are counted only by the end-of-crawl analysis, so they read 0 while a crawl runs and in a paused crawl; the whole-crawl checks appear only after analysis.
- A crawl whose start address never answers ends `done` with one error row (exit 0 in the CLI without `--fail-on error`).
- Every page of grid rows runs a sorted `OFFSET` query and a `COUNT(*)` on main's thread: about 1.3 s at offset 125,000 of 250,000 rows on a non-indexed sort. Search is a `LIKE '%term%'` scan.
- Measured on a generated 30,000-page site through the CLI (concurrency 10, raw): 46.5 s, peak memory 347 MB, flat across the crawl.
- robots.txt Sitemap lines are parsed but not used for discovery.
- With a file type off, files of that type get no broken, slow or redirect checks.
- The render pool uses at most two windows whatever the concurrency.
- Outputs are built one at a time. A PDF needs Electron: the command line tool prints it through the render host and fails that one output without it.
- Schedules run only while the app is open or in the tray; there is no start at login.

The complete list, including what no person has tried yet, is under "Known gaps" in `CLAUDE.md`. Near-term work is in `TODO.md`.

## Packaging and releasing

- **Package.** `electron-builder.yml` builds a `.deb` for Linux x64. The crawl worker, the output worker and `cli.js` sit outside the asar archive because they run as separate files.
- **Hardening.** Electron fuses turn off Node's inspect arguments and `NODE_OPTIONS`, and turn on cookie encryption and asar-only loading. `runAsNode` stays on because the CLI wrapper depends on it. A packaged build started with a remote debugging, inspect or `--js-flags` switch exits with code 2 (`electron/switchGuard.ts`). `node scripts/check-fuses.mjs` reads a built binary's fuses. The build is not code-signed.
- **Release.** On `staging`, set `version` in `package.json` and give the changelog's top section its `## X.Y.Z - date` heading and a bold headline. Merge the staging -> main pull request (merge commit), push the tag `vX.Y.Z` on `main`, then fast-forward `staging` to `main` (`git push origin origin/main:staging`). `.github/workflows/release.yml` checks the tag against `package.json`, runs the typecheck and tests, builds the `.deb`, checks the fuses, writes `SHA256SUMS` and creates a draft release with notes taken from `CHANGELOG.md`. Check the draft's files, then publish it by hand. Never mark it as a pre-release: the app's update check and the website's installer read GitHub's "latest release", which ignores those.
- **Website.** After publishing, run the **Deploy website** workflow (manual only; pick `main` as the branch, since the form offers `staging`). The site is at <https://areimel.github.io/yelling-toad-website-scanner/>; see `website/README.md`.

There is no auto-update: the app makes one request to GitHub's API at startup and shows a notice with a link to the release page.

## Roadmap

`docs/PRD.md` lists what is built and the later phases, roughly in order: a column chooser and saved filters, crawl configuration profiles (include and exclude patterns, cookies, authentication, proxy), Windows and macOS builds, list mode, the sitemap audit (reading a site's own sitemap against the crawl), custom search and extraction, crawl comparison, and more.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the rules in brief and the commit style, and [SECURITY.md](SECURITY.md) to report a vulnerability. The licence is MIT; see [LICENSE](LICENSE).
