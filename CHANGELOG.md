# Changelog

## 0.1.0 - 2026-12-09

**First demo of Yelling Toad**

A free desktop crawler for SEO audits: crawl a site, read its issues, inspect any URL and export CSV.

- First demo of Yelling Toad, a free desktop website crawler for SEO audits, built on the Electron app template; the template's eight demo apps are removed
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
- Toad theme (soft and hard, light and dark) is the default; the template's five themes stay
- Tests: engine and query tests against a local fixture site, and an end-to-end suite that crawls it through the real app
