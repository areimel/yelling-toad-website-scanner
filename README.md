# Yelling Toad

A free, open-source desktop website crawler for SEO audits. Give it a start address and it fetches the page, follows the links it finds on the same site, and records what it sees about every address: status, redirects, titles, meta descriptions, headings, canonicals, robots directives, images, response times and the links between pages. The result is a table of every URL plus a list of problems to fix.

It belongs to the same category as Screaming Frog SEO Spider. The difference is that nothing is held back: no URL cap, no locked features, no account, no licence key and no telemetry. Its limits are the machine it runs on and the politeness rules it follows. Crawl data stays on your machine, and a local app can crawl a staging site on a private network.

**Public beta (0.1.1), Linux x64 only.** Its automated suites run it against a local test site, and it has had a small amount of real use. Expect rough edges. Windows and macOS builds are not available yet. If something breaks, please [open an issue](https://github.com/areimel/yelling-toad-website-scanner/issues) with what you did and what you saw (the log is `logs/main.log` in the data folder).

![Yelling Toad's Home screen: the start form, the next queued crawl, a recent finished crawl and the 0.1.1 release news](docs/screenshots/home.png)

Website: <https://areimel.github.io/yelling-toad-website-scanner/>

## Install

You need a Debian-based Linux on x86_64 (Debian, Ubuntu, Pop!_OS, Mint and the like).

**From the release.** Download `yelling-toad_0.1.1_amd64.deb` and `SHA256SUMS` from the [latest release](https://github.com/areimel/yelling-toad-website-scanner/releases/latest), then:

```bash
sha256sum -c SHA256SUMS
sudo apt install ./yelling-toad_0.1.1_amd64.deb
```

**One line.** The website's installer finds the latest release, downloads the `.deb`, checks it against that release's `SHA256SUMS`, and installs it with apt. It stops without installing if the checksum does not match. Read it first at `https://areimel.github.io/yelling-toad-website-scanner/install.sh` if you like.

```bash
curl -fsSL https://areimel.github.io/yelling-toad-website-scanner/install.sh | bash
```

Then open Yelling Toad from your app launcher, or run `yelling-toad`.

**Uninstall** with `sudo apt remove yelling-toad`. Your crawls and settings stay in your data folder (see "Where your data lives"); delete it by hand if you want them gone.

The build is not signed. There is no auto-update; the app only tells you when a newer release exists.

## What it does

- **Crawling.** Breadth-first from a start URL, internal links followed, external links checked once each (HEAD, then GET when HEAD is refused). robots.txt is respected by default (Allow, Disallow, `*` and `$` wildcards, Crawl-delay up to 10 s). Redirects are recorded hop by hop, never followed silently.
- **Fetch types.** Pages are always crawled. PDFs, images, CSS, JavaScript, videos, fonts and file extensions you type (for example `zip, docx`) are off by default; turn them on under the address field or in Settings > Crawling. Unfetched images still list in the Images tab.
- **Two modes.** Raw fetches the HTML the server sends. Rendered also loads each internal HTML page in a hidden, locked-down browser window, runs its scripts and reads the result, so links added by JavaScript are found.
- **Ten views**, as tabs: Internal, External, Response codes, URL, Page titles, Meta description, Headings, Canonicals, Directives, Images. Each has its own columns, filters, sort and search.
- **40 checks** in three severities (6 errors, 15 warnings, 19 notices), in an Issues panel with counts. Clicking a check filters the table to the URLs that have it. Some checks run per page while crawling; the rest (duplicates, broken links, redirect chains and loops, broken canonicals, and similar) run when the crawl ends.
- **URL detail**: every recorded field with the indexability reason, the URL's issues and redirect chain, then its inlinks, outlinks, images and response headers.
- **Saved crawls.** Each crawl is one SQLite file. Reopen a crawl days later without network access; pause and resume; a crawl cut off by a quit or crash can be resumed too.
- **CSV export** of the current view with its filter, search and sort (all matching rows, not just the loaded ones).
- **Job queue and schedules** (see below).
- **Settings** for concurrency (default 5), delay, robots.txt, user agent, maximum URLs and depth (0 means no limit), external checks, following nofollow links, subdomains, timeout and the render wait. By default there is no delay between requests, so set one (Settings > Crawling) before crawling a small or slow server.
- **Six themes** (Toad by default, Blueprint, Graphite, Kraft, Gruvbox, Kojima), each soft or hard, light or dark, with an accent override. A CPU and memory readout for the whole app sits in the footer; switch it off in Settings > Behaviour.

![The crawler workspace after a finished crawl: a grid of URLs, the Issues panel grouped by errors and warnings, and the details of the selected address](docs/screenshots/crawler.png)

## Your first crawl

The app opens on Home: the start form, a strip to resume or watch a crawl, shortcut tiles, your recent crawls and App news. `Ctrl+Shift+H` brings you back to Home from anywhere.

1. Type an address in the start form. `example.com` becomes `https://example.com/`. Only http and https work; local and private hosts (`localhost:8080`, `192.168.1.20`) are allowed on purpose, so staging sites can be crawled. An address typed without a scheme gets `https://`, so for a server that only speaks plain http, type `http://` yourself (`http://localhost:8080`).
2. Choose Raw or Rendered, tick any extra file types you want fetched, and press Start crawl. The crawler opens and rows appear as they are crawled.
3. Pause keeps the queue so you can resume later. Stop ends the crawl and runs the end-of-crawl checks on what was crawled.
4. Pick a check in the Issues panel to filter the table, select a row to see its detail, and use Export CSV (`Ctrl+E`) for a spreadsheet.

Each crawl keeps a copy of the settings it started with, and a resumed crawl uses that copy. The Crawls sheet (`Ctrl+1`) lists every saved crawl.

### Raw or rendered

Raw is fast and is what most crawls need. Rendered does the raw request first (status, headers and redirects always come from it), then loads each internal HTML page that answered 2xx in a hidden browser window, waits for the render wait (2 s by default) and reads the page. It finds links that only exist after scripts run, but it is much slower: on the local test site it took about 18 times as long as a raw crawl. It uses at most two hidden windows, which have no access to the app, deny every permission and download nothing. It never scrolls or clicks, so content that loads on scroll or interaction is missed.

## Queue and schedules

Only one crawl runs at a time. The Jobs sheet (`Ctrl+3`) holds the rest.

- **Queue.** While a crawl runs, the start form's button reads "Add to queue". Queued crawls run one after another. You can move them up or down, remove them, or retry one that could not start. If a crawl is paused or the app was closed with jobs waiting, the queue waits for "Continue queue".
- **Schedules.** Run a crawl once at a date and time, or repeat it daily, weekly on chosen days, or monthly, with an optional end date. A scheduled run joins the queue like any other job.
- **Only while the app is running.** Schedules fire only while Yelling Toad is open or in the tray (Settings > Behaviour, close to tray). A run missed because the app was closed or the machine slept is skipped, not caught up. There is no start at login.

![The Jobs sheet, Schedules tab, listing nightly, weekly and monthly scheduled crawls with their next run times](docs/screenshots/jobs.png)

## Where your data lives

Everything is in the app's data folder (Settings > Data > Show data folder opens it; on Linux it is under `~/.config/`). The list of crawls is `crawls.json`; each crawl's results are `crawls/<id>.db`, an SQLite file you can open with any SQLite tool. Settings > Data can export and import your settings and schedules (crawl files and the queue are not part of that export) and can reset everything, which deletes the crawls too.

**Privacy and network.** There is no telemetry, no account and no fonts or scripts from a CDN. Besides the crawl itself, the app makes one request at startup: it asks GitHub's API for the latest release so Home can say when a newer version exists. It reads only the version name. Turn it off in Settings > Behaviour ("Check for new versions").

## Command line

The installed package also provides `yelling-toad-cli`, which shares the crawl engine and the data folder with the app, so a script or an agent can crawl, list, read and export without a window. It needs no separate Node install.

```bash
yelling-toad-cli crawl https://example.com --export site.csv
yelling-toad-cli list
yelling-toad-cli schema     # every command, flag, error code and exit code, as JSON
```

Results go to stdout as JSON when stdout is not a terminal. While the app is open on the same data folder, commands that write (`crawl`, `resume`, `delete`) refuse to run. The CLI knows nothing of the queue or schedules. Commands, flags and the sharing rules are in [docs/guides/cli.md](docs/guides/cli.md).

## Known limits

- Raw mode uses Node's `fetch`: no proxy support, no HTTP/2, no option to accept invalid TLS certificates, no cookies, login or custom headers. Pages behind a login cannot be crawled yet.
- Inlink counts and the checks that need the whole crawl (duplicates, broken links, redirect chains) appear only when the crawl ends. While crawling, or in a paused crawl, inlinks read 0.
- Rendered mode is about 18 times slower than raw and does not scroll or click.
- One crawl at a time. Schedules run only while the app is open or in the tray.
- Very large crawls: sorting a deep page of a non-indexed column is slow (about 1.3 s at row 125,000 of 250,000), and search scans the whole table. A 30,000-page test site crawled in 47 s, with memory flat across the run.
- Sitemaps are not used for discovery. With a file type off, files of that type are not checked for broken links.
- Linux x64 `.deb` only, unsigned. The installed `.deb`, the tray, notifications and long schedules have had little hands-on use.

The full list is under "Known gaps" in `CLAUDE.md`.

## Run from source

You need Linux, Node 24 and pnpm 11 (the exact pnpm version is pinned in `package.json`; `corepack enable` provides it).

```bash
pnpm install
pnpm dev          # Vite, the main-process build in watch mode, and Electron
pnpm build        # type-check and build everything
pnpm dist         # build the .deb in release/
```

Before every commit: `pnpm typecheck && pnpm test`. `pnpm test:e2e` runs the Playwright suite on the built app and needs Xephyr or Xvfb. `CLAUDE.md` is the full guide to the code: layout, how a crawl runs end to end, the rules and the security model. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to contribute and [SECURITY.md](SECURITY.md) to report a vulnerability. `website/` is the public Astro site, a separate pnpm project; see `website/README.md`.

## Roadmap

`docs/PRD.md` lists what is built and the later phases, roughly in order: a column chooser and saved filters, crawl configuration profiles (include and exclude patterns, cookies, authentication, proxy), Windows and macOS builds, list mode, XML sitemaps, custom search and extraction, crawl comparison, and more. `TODO.md` has the near-term work and the known gaps.

## Licence

MIT; see `LICENSE`.
