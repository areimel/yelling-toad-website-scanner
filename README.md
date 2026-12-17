# Yelling Toad

A free, open-source desktop app that crawls a website and lists what needs fixing for search engines. Give it an address and it visits the page, follows the links to the rest of the site, and notes what it finds on every page: whether it loads, where it redirects, its title and description, its headings, its images and the links between pages. You get a table of every address and a list of problems to fix.

It does the same job as Screaming Frog SEO Spider, with nothing held back: no page limit, no locked features, no account, no licence key and no tracking. Your crawls stay on your computer.

**Public beta (0.1.1), Linux only for now.** It has been tested by its automated checks and a small amount of real use, so expect rough edges. Windows and macOS versions are not available yet. If something breaks, please [report it](#getting-help).

![Yelling Toad's Home screen: the start form, the next queued crawl, a recent finished crawl and the 0.1.1 release news](docs/screenshots/home.png)

Website: <https://areimel.github.io/yelling-toad-website-scanner/>

## Install

You need a 64-bit PC running Debian, Ubuntu, Pop!_OS, Mint or a similar Linux.

**The quick way.** Paste this into a terminal. It downloads the latest version, checks the download is intact and installs it:

```bash
curl -fsSL https://areimel.github.io/yelling-toad-website-scanner/install.sh | bash
```

**By hand.** Download `yelling-toad_0.1.1_amd64.deb` and `SHA256SUMS` from the [latest release](https://github.com/areimel/yelling-toad-website-scanner/releases/latest) into the same folder, then run these there:

```bash
sha256sum -c SHA256SUMS
sudo apt install ./yelling-toad_0.1.1_amd64.deb
```

Then open Yelling Toad from your app launcher.

**Updates.** The app tells you on its Home screen when a newer version is out. It does not update itself: install the new version the same way.

**Uninstall** with `sudo apt remove yelling-toad`. Your crawls and settings are kept; see [Your data and privacy](#your-data-and-privacy) to remove them too.

## What it does

- **Crawls a whole site** from one address. It follows the links inside the site and checks each link to other sites once. It obeys the site's robots.txt rules unless you tell it not to.
- **Finds problems.** 40 checks in three levels (errors, warnings and notices): broken links, redirect chains and loops, missing or duplicate titles and descriptions, missing headings, images without alt text, pages search engines cannot index, and more. Click a problem to see the pages that have it.
- **Shows every page in a table**, with ten views: Internal, External, Response codes, URL, Page titles, Meta description, Headings, Canonicals, Directives and Images. Each can be filtered, sorted and searched.
- **Explains each address.** Select a row to see everything recorded about it, why it can or cannot be indexed, the pages that link to it, the links it contains, its images and the server's response headers.
- **Reads pages built by JavaScript.** Rendered mode loads each page as a browser would, so links and content added by scripts are found.
- **Lets you choose what to fetch.** Pages are always crawled. PDFs, images, CSS, JavaScript, videos, fonts and other file types are off by default and can be switched on.
- **Saves every crawl.** Reopen one days later without an internet connection. Pause a crawl and carry on later, even after closing the app.
- **Exports to CSV**, for a spreadsheet: the view you are looking at, with its filter, search and sort.
- **Queues and schedules crawls**, so several sites can run one after another, or on a timetable.
- **Makes sitemaps and reports.** A finished crawl can produce a sitemap for search engines (XML), a tree of the site (Markdown), or a CSV or JSON list of its pages, and a report of the crawl in Markdown or PDF.
- **Six colour themes**, each in light and dark.

![The crawler workspace after a finished crawl: a grid of URLs, the Issues panel grouped by errors and warnings, and the details of the selected address](docs/screenshots/crawler.png)

## Your first crawl

The app opens on Home. `Ctrl+Shift+H` brings you back there from anywhere.

1. Type an address in the start form, such as `example.com`.
2. Choose Raw or Rendered (see below), tick any extra file types you want fetched, and press **Start crawl**. Rows appear as pages are crawled.
3. **Pause** keeps your place so you can resume later. **Stop** ends the crawl and runs the final checks on what was crawled so far.
4. Pick a problem in the Issues panel to filter the table, select a row to see its details, and use **Export CSV** (`Ctrl+E`) for a spreadsheet.

Every saved crawl is listed on the Crawls screen (`Ctrl+1`).

**Crawling a test or staging site.** Local and private addresses such as `localhost:8080` or `192.168.1.20` work. An address typed without `http://` or `https://` is treated as https, so for a server without https, type `http://` yourself (`http://localhost:8080`).

**Be kind to small servers.** By default the app asks for up to 5 pages at once with no pause between them. For a small or slow site, set a delay in Settings > Crawling first.

### Raw or rendered

- **Raw** reads the page as the server sends it. It is fast and right for most sites.
- **Rendered** also loads each page in a hidden browser and runs its scripts. Use it when a site builds its pages or menus with JavaScript. It is much slower (about 18 times slower in our tests), and it does not scroll or click, so content that only appears after scrolling is missed.

## Queue and schedules

One crawl runs at a time. The Jobs screen (`Ctrl+3`) holds the rest.

- **Queue.** While a crawl is running, the start button reads **Add to queue**. Queued crawls run one after another. You can reorder them, remove them, or retry one that could not start. If you pause a crawl, or reopen the app with crawls still waiting, the queue waits until you press **Continue queue**.
- **Schedules.** Run a crawl once at a set date and time, or repeat it daily, weekly on chosen days, or monthly, with an optional end date.
- **The app must be running.** Schedules only run while Yelling Toad is open, or closed to the tray if you have switched that on (Settings > Behaviour). A run that was missed because the app was closed or the computer was asleep is skipped. The app does not start by itself when you log in.

![The Jobs sheet, Schedules tab, listing nightly, weekly and monthly scheduled crawls with their next run times](docs/screenshots/jobs.png)

## Sitemaps and reports

The **Output** row under the address field (on Home, and in the crawl's top bar) chooses what a crawl makes when it ends. Tick **Markdown report** or **PDF report** for a summary of the crawl: its totals, its problems with example addresses, and the pages with the most problems. Tick **Sitemap** and choose its formats:

- **XML** is for search engines. It lists the pages that can be indexed, on the site's main address. A site over 50,000 pages is split into several files, with an index file that points to them.
- **Markdown** is a tree of the site by its addresses, with each page's title.
- **CSV** and **JSON** list one row for each page, for a spreadsheet or another tool.

Outputs are made when a crawl finishes, including queued and scheduled crawls. A crawl that was paused or failed makes none. You can also make them later for any finished crawl with **Make outputs…**, in the crawler, on the Crawls screen or in the Reports sheet.

The **Reports** sheet (`Ctrl+4`) lists every crawl's sitemaps and reports, newest first. Pick one to read it in the app, or use **Save as** to copy its files to a folder you choose, or **Show** to open where they are kept. Deleting a crawl also deletes its outputs.

## Your data and privacy

- **Everything stays on your computer**, in the app's data folder. Settings > Data > Show data folder opens it.
- **Back up or move your setup** with Settings > Data: export and import cover your settings and schedules. Saved crawls, and their sitemaps and reports, are not part of that export.
- **Reset** (also in Settings > Data) deletes everything, saved crawls, sitemaps and reports included.
- **No tracking, no account.** Apart from the sites you crawl, the app contacts the internet once when it starts: it asks GitHub whether a newer version exists. Switch that off in Settings > Behaviour ("Check for new versions").

## Known limits

- It cannot log in to a site, so pages behind a login cannot be crawled yet. It cannot use a proxy either.
- Some results appear only when a crawl ends: the count of links pointing at each page, and checks that need the whole site (duplicates, broken links, redirect chains). While a crawl is running or paused, those read as empty.
- If the start address cannot be reached at all, the crawl still ends as "Done" with a single error row. Check the address, and whether the site needs `http://`.
- Rendered mode is slow and does not scroll or click.
- One crawl at a time, and schedules only run while the app is open.
- On very large crawls (hundreds of thousands of pages), sorting and searching the table get slow.
- A site's own sitemap file is not read, so the app cannot yet compare it with the crawl. The sitemaps it makes are new and have only been tried on a small test site. When a file type is switched off, links to files of that type are not checked.
- Linux only for now, and the installer is not signed.

## Getting help

- **Something broke, or you have an idea:** [open an issue](https://github.com/areimel/yelling-toad-website-scanner/issues). Say what you did and what you saw, and which version you have (Settings > About). The app's log is `logs/main.log` in the data folder; remove any private addresses before you share it.
- **A security problem:** please report it privately, as described in [SECURITY.md](SECURITY.md).

## For developers

Yelling Toad also installs a command line tool, `yelling-toad-cli`, that runs the same crawler from a terminal or a script; its guide is [docs/guides/cli.md](docs/guides/cli.md). Building from source, how the crawler works, the technical limits and how releases are made are in [README-DEV.md](README-DEV.md). To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md); pull requests go to the `staging` branch, not `main`.

## Licence

MIT; see [LICENSE](LICENSE).
