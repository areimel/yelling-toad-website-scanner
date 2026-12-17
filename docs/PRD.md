# Yelling Toad Website Scanner: product requirements

Date: 2026-12-09. Status: draft for the owner's review; phases P0 to P5 are built (see "Build status" below). Engineering design: `docs/superpowers/specs/2026-12-09-yelling-toad-design.md`.

## What it is

Yelling Toad Website Scanner ("Yelling Toad" in the app) is a free, open-source desktop SEO site crawler. A crawler starts at one address, fetches the page, follows the links it finds on the same site, and records what it sees about every address: the HTTP status, redirects, titles, descriptions, headings, canonical tags, robots directives, images, response times and the links between pages. The result is a table of every URL on the site plus a list of problems, which an SEO specialist uses to plan fixes.

It belongs to the same category as Screaming Frog SEO Spider, the commercial desktop crawler most SEO people already know. That product has a free tier and a paid licence; the free tier caps the number of URLs per crawl and locks some features, such as JavaScript rendering and saving crawls.

## Why

The owner works in web and SEO and has built terminal versions of this tool before. Some limits and feature locks in commercial crawlers exist to move free users to a paid licence rather than for any technical reason. Yelling Toad has no artificial limits: no URL cap, no locked features, no account, no licence key and no telemetry. Its limits are the machine it runs on and the politeness rules it follows.

It is a desktop app, not a web service, because a crawl of a large site produces a lot of data that is the user's own, often for client sites under confidentiality, and because a local app can crawl staging sites on a private network.

## Who it is for

| User | Typical situation |
| --- | --- |
| SEO specialist | Audits a site before and after a migration, a redesign or a content clean-up; knows crawler tools well and expects familiar terms |
| Agency account or technical lead | Audits client sites, exports findings into a report or a ticket list, keeps past audits to compare |
| Marketer or content editor | Checks titles, descriptions and headings on their own site without learning a developer tool |
| Web developer | Finds broken links, redirect chains and noindex mistakes before a release, often on a staging host |
| Small site owner | Wants a free, one-off health check with no sign-up |

## Jobs it is hired for

1. Find broken links and the pages that link to them, internal and external.
2. Find redirects, redirect chains and loops, and the links that should point at the final address.
3. Audit page titles, meta descriptions and headings: missing, duplicated, too long or too short.
4. Check indexability: which pages can appear in search results, and why the others cannot (noindex, canonicalised elsewhere, blocked by robots.txt, non-200 status).
5. Check canonical tags: missing, multiple, pointing elsewhere, pointing at a broken page.
6. Export a filtered table as CSV for a report, a spreadsheet or a ticket system.
7. Reopen a past audit days later without crawling the site again, and resume a crawl that was paused or interrupted.
8. Crawl a site that builds its links with JavaScript, and see what a browser sees.

## Product principles

- **No artificial limits.** No URL cap, no locked feature, no account, no nag screen. A limit exists only to protect the user's machine or the site being crawled, and the user can change it.
- **Local-first.** Crawl data stays on the user's machine, in files the user can find and delete. Nothing is uploaded. The only network traffic is the crawl requests themselves.
- **Polite by default.** robots.txt is respected unless the user turns that off. Concurrency defaults to five requests at a time, with an optional delay between requests, and a Crawl-delay in robots.txt is honoured (up to 10 seconds). The user agent names the tool and links to its home page, so a site owner can find out who is crawling them.
- **Familiar.** People who know commercial crawlers should recognise the layout and the words: tabs per topic (Internal, External, Response codes, Page titles, Meta description, Headings, Canonicals, Directives, Images), a filter per tab, an issues overview, and a detail pane with inlinks and outlinks. Familiar does not mean a copy; the look is its own.
- **Fast on big sites.** The table is virtualized and paged from a database, so a crawl of hundreds of thousands of URLs scrolls, sorts and filters without loading everything into memory. The window stays responsive while a crawl runs.
- **Readable code.** It is built on the owner's Electron app template and follows its rules: small files, pure tested logic, one source of truth for each list of things. A contributor should be able to add an issue check or a column by editing one table.

## Terms

| Term | Meaning |
| --- | --- |
| Crawl | One run of the crawler from a start URL, saved as one file on disk |
| Start URL | The address the crawl begins at; it also defines which host is "internal" |
| Internal URL | An address on the same host and port as the start URL (optionally including subdomains) |
| External URL | Any other address linked from an internal page; checked once, never crawled further |
| Raw mode | Fetch each page's HTML as the server sends it, without running scripts |
| Rendered mode | Also load internal HTML pages in a hidden browser window, run their scripts, and read the resulting page |
| Indexable | A page that returns 200, is not noindex, is not canonicalised to another URL and is not blocked by robots.txt |
| Issue | A named check that a URL fails, with a severity: error, warning or notice |
| Inlink / outlink | A link pointing to a URL from another crawled page / from this page to another URL |
| View | A tab of the results table: a set of rows, a set of columns and its filters |

## Feature inventory

Phases P0 to P5 were built in the first session and make up the first demo (version 0.1.0). Later phases are described below the table and are not built.

| Feature | What it does | Phase |
| --- | --- | --- |
| Rebrand | Name, ids, icons and package metadata changed from the template to Yelling Toad | P0 |
| Strip template demos | The eight demo apps are removed; shared plumbing (themes, settings, store, menu, palette, tray, notifications, styleguide) stays | P0 |
| Toad theme | A sixth theme, the default: olive and moss-brown grounds, copper accent, light and dark, soft and hard contrast | P0 |
| Crawl frontier | A queue of URLs to fetch, breadth-first by depth, stored in the crawl file so it survives a quit | P1 |
| robots.txt | Fetched per host, Allow/Disallow with wildcards, Crawl-delay; blocked URLs are recorded, not fetched | P1 |
| Raw fetch | HTTP request per URL with timeout, body size caps and redirect recording (each hop is its own row) | P1 |
| HTML extraction | Title, meta description, headings, canonical, meta robots, language, word count, links, images and resources | P1 |
| Indexability | Whether each page is indexable, and the reason when not | P1 |
| Per-crawl database | Each crawl is one SQLite file in the app's data folder | P1 |
| Background engine | The crawler runs in a worker thread, off the window's thread | P1 |
| Workspace tabs | Ten views: Internal, External, Response codes, URL, Page titles, Meta description, Headings, Canonicals, Directives, Images | P2 |
| Virtualized grid | Scrolls any number of rows; rows load in pages as they come into view | P2 |
| Sort, filter, search | Sort by any column, filter by view predicate or issue, search text | P2 |
| Live progress | Crawled, queued, discovered, errors, issues, elapsed time and rate, updated while crawling | P2 |
| Start, pause, stop | Control the crawl from the top bar | P2 |
| Issues overview | 40 checks in three severities, grouped, with counts; clicking one filters the table | P3 |
| URL detail | Details, Inlinks, Outlinks, Images and Headers for the selected row | P3 |
| External link checking | Every external link is requested once (HEAD, then GET when HEAD is refused) for its status | P3 |
| Saved crawls | List of past crawls; open, rename, delete, resume | P4 |
| CSV export | Export the current view with its filter, search and sort | P4 |
| JavaScript rendering | Rendered mode, in hidden locked-down browser windows | P5 |
| Crawl settings | Concurrency, delay, robots.txt, user agent, URL and depth limits, external checks, nofollow, subdomains, timeout, render wait | P1 to P5 |
| Column chooser and saved filters | Choose and reorder columns; save a filter and search as a named view | Later |
| Crawl configuration profiles | Include/exclude patterns, URL rewriting, cookies, authentication, custom headers, proxy; saved as profiles | Later |
| Windows and macOS builds | Tested installers, code signing, auto-update | Later |
| List mode | Crawl a pasted or uploaded list of URLs instead of following links | Later |
| XML sitemaps | Generate: sitemaps (XML, Markdown tree, CSV, JSON) from a crawl. Audit: check existing sitemaps against the crawl | Built in part |
| Custom search and extraction | Find pages containing text; extract values by CSS selector, XPath or regex into columns | Later |
| Crawl comparison | Diff two crawls of the same site | Later |
| Structured data | Extract JSON-LD and microdata; validate against schema.org types | Later |
| Duplicate content | Exact and near-duplicate page detection | Later |
| SERP checks | Pixel-width title and description checks and a search result preview | Later |
| hreflang | Audit language and region alternates | Later |
| Reports | Markdown and PDF report of a crawl, read in a Reports sheet | Built |
| Scheduling and CLI | Job queue and schedules built (in the app, while it runs); a headless CLI for scheduled runs still to come | Built in part |
| Visualisations | Crawl tree, directory tree, force-directed link graph | Later |
| Integrations | Search Console, PageSpeed Insights, analytics, with the user's own keys | Later |
| Accessibility checks | Automated accessibility rules per page | Later |
| Spelling and grammar | Spelling and grammar checks on page text | Later |

## Build status

| Phase | Status | What shipped |
| --- | --- | --- |
| P0 | Built | Name, ids, scheme and icons are Yelling Toad; the eight demos and their IPC, features and dependencies are gone; the Toad theme is the default |
| P1 | Built | The worker-thread engine: SQLite frontier, robots.txt, raw fetch, htmlparser2 extraction, indexability, live checks, one file per crawl |
| P2 | Built | The workspace: top bar, ten view tabs, virtualized paged grid with sort, filter and search, live progress, start, pause, resume and stop |
| P3 | Built | The Issues panel (40 checks), end-of-crawl analysis, the detail pane with five tabs, external link checks, open and copy by id |
| P4 | Built | The Crawls screen (open, rename, delete, resume), interrupted crawls at startup, CSV export with formula escaping |
| P5 | Built | Rendered mode in up to two hidden, locked-down windows, the raw request still made first |

None of it has been used by a person on a real site yet; the tests and screenshot runs use a local fixture site. `CLAUDE.md` ("Known gaps") lists what is untested and the known limits. Where the build departs from the design, the design document's "As built" section says so.

## Requirements for the built phases

Each statement is meant to be testable, by vitest against the fixture site (a small local web server with known pages and faults), by the capture harness, or by the end-to-end suite.

### P0: rebrand and strip

1. The app's name, package name, app id, URL schemes and window title say Yelling Toad; `tests/brand.test.ts` passes against `package.json` and `electron-builder.yml`.
2. None of the eight template demos (Notes, Tasks, Editor, Clipboard, Timer, System info, News, Player) is reachable, and their IPC channels, main-process features and dependencies (such as `markdown-it` and the media scheme) are gone.
3. Settings, themes, the native menu, the command palette, the tray, notifications, data export and import, and the dev-only styleguide still work.
4. Toad is the default theme and passes `pnpm theme:check toad` in all four variants (light and dark, soft and hard). The other five themes stay selectable.
5. The app opens on Home, the landing screen (start a crawl, resume, recent crawls, App news). The default window is 1280x800 and cannot be made smaller than 960x600.

### P1: crawl engine

1. Given a start URL, the crawler fetches it and every internal URL reachable through links, breadth-first by depth.
2. An internal URL is one with the same host and port as the start URL; with "crawl subdomains" on, subdomains of the start host also count.
3. Each URL is fetched once. Addresses are normalised before comparison (fragment removed, scheme and host lower-cased, default port dropped), so `/a#x` and `/a` are one URL.
4. robots.txt is fetched once per host before any other request to it. Rules for the `YellingToad` user agent token are used when present, else rules for `*`. The longest matching Allow or Disallow rule wins; `*` and `$` work as in common crawler practice. A blocked URL is recorded with the issue "Blocked by robots.txt" and is not fetched. Crawl-delay is honoured up to 10 seconds.
5. With "respect robots.txt" off, robots.txt is not used to block anything.
6. Redirects are not followed silently. Each 3xx response is its own row with its status and target, and the target is queued as a URL of its own.
7. A request that takes longer than the timeout (default 20 seconds) is abandoned and recorded as a timeout. DNS failures, refused connections, TLS errors, timeouts and oversized bodies are recorded as distinct error kinds with no status.
8. HTML bodies are read up to 10 MB. Non-HTML bodies are never downloaded in full; their size is taken from `Content-Length` or counted up to a cap.
9. For every HTML page the crawler records the title, meta description, first H1 and H2 with counts, canonical, meta robots, `X-Robots-Tag`, language, word count, and every link, image, stylesheet, script and iframe with anchor text, alt text and nofollow.
10. Pages declared in a non-UTF-8 charset (for example ISO-8859-1) are decoded correctly. A `<base href>` is applied when resolving relative links.
11. `mailto:`, `tel:` and `javascript:` links are ignored. A link repeated on one page is stored once.
12. Each page gets an indexable flag and, when not indexable, a reason.
13. When a maximum URL count is set, the crawl fetches at most that many internal URLs (counted as they are fetched) and records the remaining internal URLs as skipped; external checks still run. When a maximum depth is set, anchor and canonical links beyond it are recorded but not fetched (images, stylesheets, scripts and frames of a crawled page are fetched whatever their depth). 0 means no limit.
14. Concurrency (1 to 20, default 5) and delay between requests (0 to 10 seconds, default 0) are respected.
15. Each crawl is one SQLite file in the app's data folder, written only by the engine. Crawl results survive an app quit or crash.
16. The engine runs in a worker thread. The window stays responsive (scrolling and clicking without visible stalls) during a crawl of the fixture site at concurrency 20.

### P2: workspace

1. The workspace shows a top bar with a URL field, a Raw/Rendered switch, Start, Pause and Stop buttons and a progress readout; tabs for the ten views; a toolbar with a filter dropdown (with counts), a search field and Export CSV; the results grid; an Issues panel on the right; and a detail pane at the bottom.
2. Every view's first column is the address. Columns per view are defined once and drive the grid, the SQL and the CSV.
3. The grid shows rows as they are crawled. A row's values update without the grid jumping or blanking.
4. Sorting by any column, choosing a filter, or typing a search updates the grid within a second on a crawl of 250,000 URLs (the target to confirm in spike S4).
5. Up, Down, Page Up, Page Down, Home and End move the selection; Enter opens the selected row's detail. The tab strip works with arrow keys.
6. Column widths can be changed by dragging the header edge.
7. Progress shows crawled, queued, errors, issues, URLs per second and elapsed time, updated at most four times a second. (The discovered count is in the progress event but not shown.)
8. Start is refused with a clear message when another crawl is running. Only one crawl runs at a time.
9. Pause stops new requests, lets requests in flight finish, and saves the queue. Resume continues from where it stopped and ends with the same set of URLs as an uninterrupted crawl.
10. Stop ends the crawl; the remaining queue is not fetched, and the post-crawl checks run on what was crawled.

### P3: issues, detail and external links

1. The Issues panel lists every issue with at least one URL, grouped by severity (Errors, Warnings, Notices), each with its label and count. Severity is shown by label and count, not by colour alone.
2. Clicking an issue switches to that issue's view and filters the table to the affected URLs.
3. Each issue has a one-line help text explaining what it means and why it matters.
4. Issues checkable from one page are recorded while crawling; issues that need the whole crawl (duplicates, broken links, redirect chains and loops, canonicals pointing at broken pages, images without alt text) are computed after the crawl ends, during an "analysing" status.
5. The detail pane for a selected URL has five tabs: Details (every recorded field, the indexability reason, the issues it has and the redirect chain), Inlinks, Outlinks, Images and Headers (the response headers).
6. Inlinks and Outlinks list hyperlinks (anchor links) with the other end's address, status, anchor text, nofollow and link type, and page through large lists.
7. External links found on internal pages are requested once each: HEAD, then GET when the server answers 405 or 501. Their status appears in the External view. They are never crawled further. The check can be turned off in settings.
8. A broken external link is recorded as an issue on the internal page that links to it.
9. A URL in the detail pane or grid can be opened in the default browser or copied; only http and https addresses are opened.

### P4: saved crawls and CSV export

1. The Crawls screen lists every saved crawl with its name, start URL, mode, status, URL count, issue count, start time and finish time.
2. A crawl can be opened, renamed and deleted from the list. Delete asks for confirmation and removes the crawl's file.
3. A crawl that was paused, or interrupted by a quit or crash, can be resumed. On startup, a crawl recorded as running or analysing is shown as interrupted.
4. Opening a finished crawl shows the same tables, issues and details as at the end of the crawl, without network access.
5. Export CSV writes the current view, filter, search and sort, with all matching rows (not only the loaded ones) and the view's columns in order. The save dialog suggests `<host>-<view>-<date>.csv`.
6. A CSV cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with `'`, so a spreadsheet does not run it as a formula.

### P5: JavaScript rendering

1. In rendered mode the crawler still makes the raw request for every URL and takes status, headers and redirects from it.
2. Internal HTML pages that return 2xx are then loaded in a hidden browser window; after the page loads and a wait (default 2 seconds), the resulting HTML is read and goes through the same extractor as raw HTML.
3. Links that exist only after scripts run (the fixture's `/js-only`) are found in rendered mode and not in raw mode.
4. A page that fails to render is recorded with the issue "Rendering failed", and its raw data is kept.
5. A hostile page (alerts, print dialogs, popups, `beforeunload`, permission requests, `file://` links) produces no visible window or dialog, cannot block the crawl, and does not stop the app from quitting.
6. Rendering windows share no cookies, storage or cache with the app or with a later crawl.

### Non-functional requirements

| Area | Requirement |
| --- | --- |
| Responsiveness | The window stays responsive during a crawl: parsing and database writes happen in the worker thread, and progress events are capped at four a second |
| Scale | Target crawls of hundreds of thousands of URLs. Memory use must not grow with the number of rows shown; the queue lives in the crawl file, and the grid holds at most 20 pages of 100 rows |
| Query speed | A page of grid rows, a filter count or a sort on 250,000 URLs returns fast enough to feel immediate (target under 200 ms; spike S4 was not run as a benchmark, so this is unmeasured) |
| Durability | A crash or quit mid-crawl loses at most the last unflushed batch; the crawl can be resumed |
| Privacy | Nothing leaves the machine except the crawl requests themselves: no telemetry, no update checks, no font or script from a CDN |
| Accessibility | Every action is reachable by keyboard; focus is visible; the grid and tabs expose ARIA roles; severity is never shown by colour alone; motion respects `prefers-reduced-motion` |
| Themes | Light and dark modes, soft and hard contrast, for Toad and the five template themes; all pass the contrast check |
| Platforms | Linux (`.deb`) for the demo; Windows and macOS targets configured but not built |
| Code | Files under about 300 lines; branching logic in pure modules with vitest tests; `pnpm typecheck && pnpm test` pass on every commit |

## Security and privacy

The app has two halves. The window's page (the renderer) is sandboxed, has no Node access and cannot use the network at all: its Content-Security-Policy forbids network connections. Only the main process and the crawl worker it starts can touch the network or the disk.

Crawled content is treated as untrusted. Titles, descriptions, anchor text and headers from crawled sites are shown as plain text, never as HTML. Opening or copying a crawled address is done by asking main for a URL by its id in the crawl file, and main opens only http and https addresses. CSV cells that a spreadsheet could treat as formulas are escaped.

The template's rule is that the page never sends a URL, a path or a command to main. Yelling Toad has one deliberate exception: starting a crawl sends the start URL. That one channel validates it strictly: http or https only, at most 2048 characters, no username or password in it, a host name required. Local and private network hosts are allowed on purpose, because crawling a staging site is a core job.

In rendered mode, crawled pages run their own scripts inside hidden browser windows. Those windows use a separate, in-memory session with every permission denied, downloads cancelled, dialogs suppressed, no access to the app's preload bridge, and only http, https, data and blob requests allowed. They are destroyed when the crawl ends or the app quits.

The user agent identifies the crawler honestly, with a link to the project, and robots.txt is respected by default.

## Out of scope for the first demo and known limits

- All the later phases below.
- A column chooser, saved filters, and remembered pane sizes.
- Cookies, login, custom headers and proxies. Raw mode does not use the system proxy, does not speak HTTP/2, and has no option to accept self-signed TLS certificates on staging sites.
- Several crawls at once. Crawls queue and run one after another (built); running them in parallel is still out of scope.
- Search is a plain text scan (`LIKE`), which is slower than an index on very large crawls.
- Rendered mode makes two requests per internal HTML page (the raw fetch and the render).
- The app's data export and import does not include crawl files or the crawl list (settings only).
- The `website/` folder is the template's product site and is left untouched in this session.
- Windows and macOS builds, Electron fuses (hardening against debugging switches) and installing the `.deb` are not exercised.

## Later phases

Ordered by the value they add for the users above, highest first. Each is a direction, not a commitment; each will get its own design before it is built.

### Column chooser and saved filters

Users of crawlers live in the table. Let them show, hide and reorder columns per view, and save a filter plus search plus sort as a named entry in the filter dropdown. Requirements: choices persist per view in settings; the CSV export follows the visible columns; the source of truth stays `columns.ts` and `views.ts` (a chooser picks from them, it does not define new ones).

### Crawl configuration profiles

Real audits need control over what is crawled. Add include and exclude patterns (regex on the URL), URL rewriting (remove parameters, force lower case), cookies, HTTP basic and form authentication, custom request headers, a proxy, and an option to accept invalid TLS certificates for staging. Group them into named profiles chosen at crawl start, snapshotted into the crawl file like today's settings. Credentials must be stored with the OS keychain (Electron `safeStorage`), never in plain JSON.

### Windows and macOS builds, signing and auto-update

The tool is only free to people who can install it. Build and test the Windows (NSIS) and macOS (dmg) targets, sign them, and add an optional, user-controlled update check against GitHub releases. Turn on Electron fuses before the first public release.

### List mode

Crawl a pasted or uploaded list of URLs, without following links, to check a migration map, a set of landing pages or a backlink list. Requirements: one URL per line, validated like the start URL; duplicates removed; depth 0; all the same columns and issues; mixed hosts allowed (each its own robots.txt).

### XML sitemaps

Built in part. Generate: built. A crawl writes a sitemap of its indexable 200 pages on the start URL's origin (XML, split at 50,000 URLs or 50 MB), a Markdown tree, and CSV and JSON lists; see `CLAUDE.md`, "Crawl outputs". Audit, still to come: read `robots.txt` sitemap lines and `/sitemap.xml` (including sitemap indexes and gzip), and report URLs in the sitemap but not found by the crawl (orphans), URLs found but not in the sitemap, and sitemap URLs that are non-200, non-indexable or canonicalised.

### Custom search and custom extraction

Find pages that contain (or do not contain) a text or regex in the HTML or visible text, and extract values into new columns by CSS selector, XPath or regex (for example prices, author names, analytics ids). Requirements: up to a reasonable number of rules per crawl, stored in the crawl config; results in their own table keyed by URL id; works on rendered HTML in rendered mode.

### Crawl comparison

Compare two crawls of the same site: URLs added and removed, status changes, title and description changes, issues new and fixed. Requirements: crawls matched by normalised URL; results as a view with Added, Removed, Changed filters; export to CSV.

### Structured data

Extract JSON-LD, microdata and RDFa; list the types per page; validate required and recommended properties for the common schema.org types used in search features. Validation rules are data, versioned, and work offline.

### Duplicate and near-duplicate content

Exact duplicates by hash of the main text; near duplicates by a similarity measure (for example MinHash over word shingles) with a user threshold. Requirements: computed after the crawl; a view listing clusters; the main-content heuristic documented and adjustable.

### Pixel-width title and description checks, SERP preview

Search results truncate by pixel width, not character count. Measure titles and descriptions in the result font and flag those over the limit; show a preview of the result snippet in the detail pane. The font metrics ship with the app; nothing is fetched.

### hreflang

Read hreflang from HTML, headers and (later) sitemaps; check return links, self references, valid language and region codes, x-default, and that targets are indexable 200 pages.

### Reports

Built: a Markdown and a PDF (printed by Electron) summary of a crawl: totals, issues by severity with counts and examples, top problem pages. Read and saved from the Reports sheet. Generated locally. Not built yet: a one-file HTML report, and templates, so an agency can add its own heading and notes.

### Scheduling and a headless command line

Built in part: the app runs a job queue, where crawls run one after another, and schedules (once, daily, weekly on chosen days, or monthly) that add crawls to it. They run while the app is open or in the tray; a run missed while the app was closed is skipped, not caught up. Design: `docs/superpowers/specs/2026-12-10-job-queue-and-schedules-design.md`.

Still to come: starting schedules at login, and queue or schedule commands in the command line tool. The engine runs headless already (`yelling-toad crawl <url> --csv internal.csv`), and it is free of Electron imports, which makes the CLI a packaging job plus a renderer replacement for rendered mode.

### Visualisations

A crawl tree (by shortest path from the start), a directory tree (by URL path), and a force-directed graph of internal links, coloured by status or indexability. Must cope with large crawls by sampling or collapsing.

### Integrations

Optional, off by default, using the user's own API keys or OAuth tokens: Google Search Console (clicks, impressions, index status per URL), PageSpeed Insights (Core Web Vitals per URL), and analytics (sessions per URL). Data joins crawl rows by URL. Keys stored with `safeStorage`. The app still works fully with none configured, and this is the only phase in which the app would make requests other than the crawl itself, so each must be clearly opt-in.

### Accessibility checks

Run a rules engine (such as axe-core) on rendered pages and record violations per URL with their rule ids and counts. Rendered mode only.

### Spelling and grammar

Check visible page text with a local dictionary per page language; report counts per page and the words found. Local only; no text sent to a service.

## Success criteria for the demo

The demo succeeds when a person, without help, can:

1. Start a raw crawl of a real public site of a few thousand pages and watch it complete, with the window responsive throughout.
2. Find the site's broken links (internal and external) and, for each, the pages that link to it.
3. Find pages with missing, duplicated or over-long titles and descriptions.
4. Find redirects and redirect chains, and noindex and canonicalised pages.
5. Quit the app, reopen it, open the saved crawl and see the same results; pause and resume a crawl.
6. Export a filtered view as CSV and open it in a spreadsheet with correct columns.
7. Do the same with a rendered crawl, and see links that exist only after scripts run.

Machine checks back this up: the vitest crawl of the fixture site asserts the URL set, statuses, issues and inlink counts, and that pause then resume gives the same result; the e2e suite covers a raw crawl with an issue filter, detail inlinks, CSV export, a rendered crawl, relaunch and reopen, and delete.

## Open questions for the owner

1. **Licence.** The template is MIT, and the `LICENSE` file carries it over. Keep MIT for Yelling Toad, or prefer a copyleft licence (GPL or AGPL) so that forks stay open?
2. **Product site.** Should `website/` become the Yelling Toad product site (download page, installer script pointing at this repo's releases), or be removed from this repo?
3. **Severity names.** Errors, Warnings and Notices is the current wording. Is that right, or would High, Medium and Low (or another set) suit the audience better?
4. **Name in the app.** The repo is "Yelling Toad Website Scanner"; the app window and menus say "Yelling Toad". Is the short name right everywhere a user sees it?
5. **User agent.** The default user agent is `Mozilla/5.0 (compatible; YellingToad/1.0; +https://github.com/areimel/yelling-toad-website-scanner)`. Is that the right home page to name? Should there be a one-click "browser-like" preset?
6. **Thresholds.** Title 30 to 60 characters, description 70 to 155, thin content under 200 words, slow over 1 second, large image over 100 KB, long URL over 115 characters. Keep these, or make them settings now?
7. **Data export.** Should the app's export bundle include crawl files (they can be large), or stay settings only, as it is now?
8. **Roadmap order.** Is the order of the later phases above the one you want?
