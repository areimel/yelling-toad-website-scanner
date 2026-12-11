# Yelling Toad

A free, open-source desktop website crawler for SEO audits. Give it a start address and it fetches the page, follows the links it finds on the same site, and records what it sees about every address: status, redirects, titles, meta descriptions, headings, canonicals, robots directives, images, response times and the links between pages. The result is a table of every URL plus a list of problems to fix.

It belongs to the same category as Screaming Frog SEO Spider. The difference is that nothing is held back: no URL cap, no locked features, no account, no licence key and no telemetry. Its limits are the machine it runs on and the politeness rules it follows. Crawl data stays on your machine, and a local app can crawl a staging site on a private network.

Status: an early demo. It is built and tested on Linux only; Windows and macOS builds are configured but have never been run. It has been exercised by its test suites and by screenshot runs against a local test site, not yet by people on real sites at scale.

## What works today

- **Crawling.** Breadth-first from a start URL, internal links followed, external links checked once each (HEAD, then GET when HEAD is refused). robots.txt is respected by default (Allow, Disallow, `*` and `$` wildcards, Crawl-delay up to 10 s). Redirects are recorded hop by hop, never followed silently.
- **Two modes.** Raw fetches the HTML the server sends. Rendered also loads each internal HTML page in a hidden, locked-down browser window, runs its scripts and reads the result, so links added by JavaScript are found.
- **Ten views**, as tabs: Internal, External, Response codes, URL, Page titles, Meta description, Headings, Canonicals, Directives, Images. Each has its own columns, filters, sort and search.
- **40 checks** in three severities (errors, warnings, notices), in an Issues panel with counts. Clicking a check filters the table to the URLs that have it. Some checks run per page while crawling; the rest (duplicates, broken links, redirect chains and loops, broken canonicals, images without alt text) run when the crawl ends.
- **URL detail**: every recorded field with the indexability reason, the URL's issues and redirect chain, then its inlinks, outlinks, images and response headers.
- **Saved crawls.** Each crawl is one SQLite file. Reopen a crawl days later without network access; pause and resume; a crawl cut off by a quit or crash can be resumed too.
- **CSV export** of the current view with its filter, search and sort (all matching rows, not just the loaded ones).
- **Settings** for concurrency (default 5), delay, robots.txt, user agent, maximum URLs and depth (0 means no limit), external checks, following nofollow links, subdomains, timeout and the render wait.
- Light and dark themes (Toad by default, plus five more), each with a soft and a hard contrast.

## The workspace

```
+--------------------------------------------------------------------+
| [ https://example.com          ] (Raw|Rendered)  Start  Pause  Stop |
|  Crawled 412   Queued 88   Errors 12   Issues 57   6.1/s   1:12     |
+------------------------------------------------+-------------------+
| Internal  External  Response codes  URL  ...   | Issues            |
| [All v] [search            ]  412 rows  Export | Errors            |
| Address          Status  Title          Words  |  Internal 4xx  12 |
| /                200     Home           640    |  Title missing  3 |
| /about           200     About us       210    | Warnings          |
| /old             301     -              -      | Notices           |
+------------------------------------------------+-------------------+
| Details  Inlinks  Outlinks  Images  Headers                        |
+--------------------------------------------------------------------+
```

The app opens on the Crawls screen, the list of saved crawls. New crawl opens the workspace above.

## Run it from source

You need Linux, Node 24 and pnpm 11 (the exact pnpm version is pinned in `package.json`; `corepack enable` provides it).

```bash
pnpm install
pnpm dev          # Vite, the main-process build in watch mode, and Electron
```

`pnpm build` type-checks and builds everything; `pnpm dist` builds a `.deb` in `release/` (the `.deb` itself has not been installed and tried yet).

## Crawl a site

1. Click New crawl (or press `n` on the Crawls screen).
2. Type an address. `example.com` becomes `https://example.com/`. Only http and https work; local and private hosts (`localhost:8080`, `192.168.1.20`) are allowed on purpose, so staging sites can be crawled.
3. Choose Raw or Rendered and press Start crawl. Rows appear as they are crawled; the top bar shows progress.
4. Pause keeps the queue so you can resume later. Stop ends the crawl and runs the end-of-crawl checks on what was crawled.
5. Pick a check in the Issues panel to filter the table, select a row to see its detail, and use Export CSV for a spreadsheet.

Only one crawl runs at a time. Crawl settings are in Settings > Crawling; each crawl keeps a copy of the settings it started with, and a resumed crawl uses that copy.

### Raw or rendered

Raw is fast and is what most crawls need. Rendered does the raw request first (status, headers and redirects always come from it), then loads each internal HTML page that answered 2xx in a hidden browser window, waits for the render wait (2 s by default) and reads the page. It finds links that only exist after scripts run, but it is much slower: on the local test site it took about 18 times as long as a raw crawl. It uses at most two hidden windows, which have no access to the app, deny every permission and download nothing.

## Where your data lives

Everything is in the app's data folder (Settings > Data > Show data folder opens it; on Linux it is under `~/.config/`). The list of crawls is `crawls.json`; each crawl's results are `crawls/<id>.db`, an SQLite file you can open with any SQLite tool. Settings > Data can export and import your settings (crawl files are not part of that export) and can reset everything, which deletes the crawls too.

The only network traffic is the crawl itself: no updates, no telemetry, no fonts or scripts from a CDN.

## Command line

A `yelling-toad` command shares the crawl engine and the data folder with the app, so a script or an agent can crawl, list, read and export without a window. From a checkout, run `pnpm build:electron` once, then `pnpm cli crawl https://example.com --export site.csv`. Results go to stdout as JSON when stdout is not a terminal, and `yelling-toad schema` describes every command, flag, error code and exit code. The commands, the sharing rules with the app and the known gaps are in [docs/guides/cli.md](docs/guides/cli.md).

## Develop

`CLAUDE.md` is the full guide to the code: layout, how a crawl runs end to end, the rules, the security model and how to check changes without a person (a screenshot harness and a local test site). `AGENTS.md` is the short version. Before every commit: `pnpm typecheck && pnpm test`. `pnpm test:e2e` runs the Playwright suite on the built app and needs Xephyr or Xvfb.

## Roadmap

`docs/PRD.md` lists what is built and the later phases, roughly in order: a column chooser and saved filters, crawl configuration profiles (include and exclude patterns, cookies, authentication, proxy), Windows and macOS builds, list mode, XML sitemaps, custom search and extraction, crawl comparison, and more. `TODO.md` has the near-term work and the known gaps. The engineering design is in `docs/superpowers/specs/2026-12-09-yelling-toad-design.md`.

`website/` is Yelling Toad's public site: an Astro site with a home page, download, docs and contact. It has its own pnpm project and checks, separate from the root gates. See `website/README.md`.

## Licence

MIT; see `LICENSE`.
