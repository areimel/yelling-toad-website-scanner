# Changelog

## Unreleased

Sitemaps and reports for each crawl, with a Reports sheet to read them.

- Output row under the address field, on Home and in the crawler, and in Settings > Crawling: tick Markdown report, PDF report or Sitemap; the outputs are made when the crawl finishes, including queued and scheduled crawls
- Sitemap in XML for search engines: the indexable pages on the start address's site, split into several files above 50,000 pages; also a Markdown tree of the site, and CSV or JSON with one row for each page (non-indexable pages can be included)
- Report in Markdown or PDF: a crawl's totals, its problems with example addresses, and the pages with the most problems
- Reports sheet (`Ctrl+4`): lists each crawl's sitemaps and reports; read one in the app, save a copy to a folder, show it on disk or delete it; Make outputs… builds them for any finished crawl
- Schedules and queued crawls keep their own output choices
- Command line tool: `crawl` takes `--report-md`, `--report-pdf`, `--sitemap`, `--sitemap-formats` and `--sitemap-all`; `outputs <crawl>` lists a crawl's outputs and `--make` makes them

## 0.1.1 - 2026-12-16

**Public beta**

The first public release: a Linux installer, a job queue and schedules, a new Home screen, and a choice of what each crawl fetches.

- Public beta for Linux (x64 `.deb`), published with a `SHA256SUMS` file; Windows and macOS builds are not available yet
- New toad artwork for the app icon, the tray, the window and Home
- Job queue: while a crawl runs, the start form's button reads "Add to queue", and queued crawls run one after another; a queue left by a pause or from the last run waits for "Continue queue"
- Schedules: run a crawl once at a date and time, or repeat it daily, weekly on chosen days, or monthly, with an optional end date; schedules run while Yelling Toad is open or in the tray, and a run missed while it was closed is skipped
- Jobs sheet: the Queue tab lists the crawls waiting their turn, with Move up, Move down, Retry for a crawl that could not start, and Remove; the Schedules tab has Run now, Edit and Delete for each schedule
- Home is the first screen: start a crawl from an inline form, resume the last unfinished crawl, open shortcut tiles, see your five most recent crawls, and read App news
- Update check: once at startup the app asks GitHub for the latest release and says so on Home; turn it off in Settings > Behaviour ("Check for new versions")
- Choose what a crawl fetches: pages always, and PDFs, images, CSS, JS, videos, fonts or any file extensions you type, all off by default; a row under the address field and Settings > Crawling remember the choice, and the command line has matching flags (`--pdfs`, `--images`, `--extensions` and more). Crawls of image-heavy sites are much faster; unfetched images still show in the Images tab
- Release notes links: the update notice and each App news entry open the release page in your browser
- Performance monitor in the footer: CPU and memory for the whole app, with a breakdown by process; switch it off in Settings > Behaviour ("Show performance monitor")
- Safer package: the installed app refuses remote debugging and inspector switches, and its Electron fuses are set
- The installed command line tool names itself `yelling-toad-cli` in its help and hints; the start form accepts addresses such as `127.0.0.1:8080`
- Rendered crawls from the command line now work on a machine with no display, such as a server; before, the hidden browser could crash at start
- Faster, steadier crawls: a crawl with a URL limit no longer hangs when many pages are still waiting; crawling is about a third faster (a 30,000-page test site went from 71 s to 47 s); the tab and issue counts are read in two passes instead of one per view and less often on very large crawls, so the window stays responsive; the results grid no longer redraws every row on each progress update; and a finished crawl leaves no `-wal` file behind

## 0.1.0 - 2026-12-09

**First demo of Yelling Toad**

A free desktop crawler for SEO audits: crawl a site, read its issues, inspect any URL and export CSV.

- First demo of Yelling Toad, a free desktop website crawler for SEO audits
- Crawl engine in a worker thread: breadth-first queue stored in the crawl file, robots.txt with Allow, Disallow, wildcards and Crawl-delay, redirects recorded hop by hop, HTML parsed with htmlparser2, indexability with a reason for every URL
- Each crawl is one SQLite file in the app's data folder; pause, resume, stop, and resume after a quit or crash
- Workspace: ten views (Internal, External, Response codes, URL, Page titles, Meta description, Headings, Canonicals, Directives, Images), a virtualized grid that loads rows a page at a time, sort, filter, search and live progress
- Issues panel with 40 checks in three severities (errors, warnings, notices); clicking one filters the table
- URL detail pane: details, inlinks, outlinks, images and response headers
- External links checked once each (HEAD, then GET when HEAD is refused)
- Crawls screen: open, rename, delete and resume saved crawls
- CSV export of the current view, filter, search and sort, with spreadsheet formula escaping
- Rendered mode: pages are also loaded in hidden, locked-down browser windows so links added by scripts are found
- Crawl settings: concurrency, delay, robots.txt, user agent, URL and depth limits, external checks, nofollow, subdomains, timeout and render wait
- Toad theme (soft and hard, light and dark) is the default, with five more themes to choose from
- Tests: engine and query tests against a local fixture site, and an end-to-end suite that crawls it through the real app
