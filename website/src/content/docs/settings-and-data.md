---
title: Settings and your data
description: Crawl settings and their defaults, themes, where your data is kept, and how to export, reset or switch off the update check.
order: 6
---

Open Settings from Home or the rail. This page covers the crawl settings, the look of the app, and how your data is stored.

## Crawl settings

Settings > Crawling holds the defaults for every new crawl. Each crawl keeps a copy of the settings it started with, and a resumed crawl uses that copy, so changing a setting later does not alter a crawl already started.

| Setting | Default | What it does |
| --- | --- | --- |
| Concurrent requests | 5 | How many pages are requested at once, from 1 to 20. Lower it for small servers. |
| Delay between requests (ms) | 0 | How long to wait between requests to the same site, up to 10,000. Raise it to be gentler. |
| Respect robots.txt | On | Skip pages the site asks crawlers not to visit. |
| Check external links | On | Request each link to another site once, to see whether it works. |
| Follow nofollow links | Off | Crawl links marked nofollow as if they were normal. |
| Include subdomains | Off | Treat subdomains of the start site as part of the crawl. |
| Maximum pages | 0 | Stop adding pages after this many. 0 means no limit. |
| Maximum depth | 0 | How many links deep to follow from the start page. 0 means no limit. |
| Request timeout (ms) | 20,000 | How long to wait for a page before counting it as unreachable. |
| Render wait (ms) | 2,000 | In Rendered mode, how long to wait after a page loads before reading it. |
| User agent | A Yelling Toad name | The name the crawler sends to each site. Some servers answer differently by name. |
| What to fetch | Pages only | PDFs, images, CSS, JS, videos, fonts and other file types, each off until ticked. |

Pages are always fetched. Reset crawl settings puts everything back to the starting values. Values outside the allowed range are adjusted to the nearest allowed one.

The crawler does not support proxies, logins, cookies or custom headers.

## Themes

Yelling Toad has six themes: Toad (the default), Blueprint, Graphite, Kraft, Gruvbox and Kojima. Each comes in light and dark, and each of those in a soft or a hard contrast, so there are four looks per theme.

In Settings > Appearance:

- Turn on Follow system to match your operating system's light or dark setting, or turn it off and use the Dark mode switch.
- Choose a Light theme and a Dark theme separately.
- Pick an Accent colour to replace the theme's accent. Use theme accent undoes it.

## Where your data is kept

Everything stays on your computer. The crawler contacts only the sites you crawl (and the one version check described below). There is no account, no tracking and no cloud copy.

Your data lives in one folder: settings, the list of crawls, the queue, schedules and one file per crawl. To see where, press Show data folder in Settings > Data, or the Data folder tile on Home.

The command line tool uses the same folder.

## Export, import and reset

Settings > Data has three actions:

- **Export data** saves your settings and schedules to one file you can move to another computer. It does not include your crawls.
- **Import data** replaces your settings with those in a file. Schedules from a file arrive switched off, so a file from elsewhere cannot start crawls by itself. Turn each one on yourself.
- **Reset all data** permanently deletes every saved crawl and your settings. Export first if you may want them back. The window size and log files are kept.

To keep a crawl's results, export a view to CSV from the crawl itself. See [Reading the results](../reading-the-results/).

## Checking for new versions

By default, once each time the app starts, it asks GitHub for the latest release. If a newer one exists, Home shows "Version X is available" with a Get it button that opens the release page. Nothing else is sent, and the app never installs updates by itself.

To switch it off, go to Settings > Behaviour and turn off Check for new versions.

Settings > Behaviour also has Close to tray, Notifications (a message when a crawl finishes) and Show performance monitor (CPU and memory in the footer).
