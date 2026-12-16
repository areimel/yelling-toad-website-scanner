---
title: Getting started
description: Install Yelling Toad on Linux, crawl your first site and find your finished crawls again.
order: 1
---

Yelling Toad crawls a website the way a search engine would and lists what needs fixing. This page takes you from install to your first finished crawl.

## Install on Linux

Yelling Toad is in public beta (version 0.1.1). It is built for 64-bit Linux only, as a `.deb` package. There are no Windows or macOS builds yet. The package is not code-signed, so check its checksum, and expect rough edges. Report bugs on the [issue tracker](https://github.com/areimel/yelling-toad-website-scanner/issues).

The quickest way is the one-line installer. Open a terminal and run the command shown on the [Download page](../../download/). It fetches the latest release, checks the package against the release's `SHA256SUMS` file and installs it for you. If the check fails, nothing is installed.

If you prefer to install by hand, download the `.deb` file and `SHA256SUMS` from the latest release (the Download page links to it), then check and install it from the folder you saved them in:

```bash
sha256sum -c --ignore-missing SHA256SUMS
sudo apt install ./yelling-toad_<version>_amd64.deb
```

Replace the file name with the one you downloaded. When it finishes, Yelling Toad appears in your application menu.

## Open the app

The app opens on Home. Home has the start form, shortcuts to All crawls, Jobs and Settings, your most recent crawls and the app news.

## Run your first crawl

1. Type an address in the web address field. You can leave out `https://`: `example.com` becomes `https://example.com/`.
2. Choose Raw or Rendered (see below).
3. Press Start crawl.

The app opens the crawl workspace. Rows appear in the table as pages are crawled, and the top bar shows how far along the crawl is.

Only http and https addresses work. Local and private addresses such as `localhost:8080` are allowed on purpose, so you can crawl a staging site.

### Raw or Rendered

- **Raw** fetches the HTML the server sends. It is fast, and it is what most sites need.
- **Rendered** also loads each page in a hidden browser window and runs its scripts, so links added by JavaScript are found. It is slower than Raw. It does not scroll or click, so content that only appears after interaction is not seen.

### What to fetch

Under the address you will see a Fetch row. Pages are always fetched. PDFs, Images, CSS, JS, Videos, Fonts and Other extensions are fetched only when you tick them.

Files you leave unticked are still found and listed, so you can see that they exist and which pages link to them. They are just not requested. That means no status code, size or response time for them, and a broken link to an unfetched file is not reported.

These boxes are ordinary settings. You can also change them in Settings > Crawling.

## Pause, resume and stop

While a crawl runs, the top bar shows Pause and Stop.

- **Pause** stops fetching and keeps the queue. Press Resume to carry on later, even after you close the app.
- **Stop** ends the crawl and keeps every page found so far. A stopped crawl cannot be resumed.

When the queue is empty the crawl ends by itself. First it works through its whole-site checks (duplicates, broken links, redirect chains), then it shows as done. Inlink counts and those checks appear at that point, not while the crawl runs.

If you quit the app during a crawl, it pauses the crawl first.

## Find your crawls again

Every crawl is saved. Home lists the most recent ones. Open All crawls (press `Ctrl+1`) for the full list. From there you can:

- **Open** a crawl to read its results again. This works offline.
- **Rename** it to something easier to find.
- **Resume** it, if it is paused or was interrupted.
- **Delete** it. Deleting removes its data for good.

Only one crawl runs at a time. If you start another while one is running, the start button reads "Add to queue". See [Queue and schedules](../queue-and-schedules/).

Next, read [Reading the results](../reading-the-results/).
