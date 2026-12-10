---
title: Command line
description: Run crawls from a terminal or a script, read the results as text or JSON, and fail a build when issues are found.
order: 5
---

The command line tool runs the same crawl engine as the app from a terminal. Use it for scripted checks, such as a nightly crawl of your site that fails when new errors appear. It reads and writes the same data folder as the app, so a crawl started from the terminal shows up in All crawls, and the app's crawls can be listed, read and exported from the terminal.

## The command name

On Linux the package installs the tool as `yelling-toad-cli`. (`yelling-toad` is the app itself.) The examples below use `yelling-toad-cli`. The tool's own help and messages print the shorter name `yelling-toad`.

## Close the app first

`crawl`, `resume` and `delete` refuse to run while the app is open on the same data folder. They also refuse while another crawl is running. Reading commands such as `list`, `show`, `issues`, `rows` and `export` work any time. To keep a script away from your app's data, give it its own folder with `--data-dir <folder>`.

The tool has no queue or schedule commands. For regular crawls from a script, use your system's own scheduler, such as cron.

## Run a crawl

```bash
yelling-toad-cli crawl https://example.com
```

Progress shows as a bar in a terminal. When the crawl ends it prints a summary and a `Next:` line with the commands to read the results. Press Ctrl+C once to pause. The crawl is saved and you can resume it later.

Useful options:

```bash
# Limit the crawl, and save the Internal view as a CSV when it ends
yelling-toad-cli crawl https://example.com --max-urls 500 --export site.csv

# Be gentler on a small server
yelling-toad-cli crawl https://example.com --concurrency 2 --delay 500

# Rendered mode, and fetch PDFs and images too
yelling-toad-cli crawl https://example.com --mode rendered --pdfs --images
```

Other flags cover depth, timeout, user agent, robots.txt (`--no-robots`), external links (`--no-external`), nofollow links, subdomains and file types. Run `yelling-toad-cli help crawl` for the full list.

## Read the results

Crawls are named by an id. You can type the first four or more characters of it, or `latest` for the most recent crawl.

```bash
yelling-toad-cli list                      # saved crawls, newest first
yelling-toad-cli show latest               # settings, totals and issue counts
yelling-toad-cli issues latest             # issues found, with counts
yelling-toad-cli rows latest --view titles --filter title_missing
yelling-toad-cli url latest /about         # one address in full
yelling-toad-cli export latest --view response --filter 4xx -o broken.csv
yelling-toad-cli resume latest             # carry on a paused crawl
yelling-toad-cli delete 0c0c7c70 --yes     # remove a crawl and its data
```

The views and filters are the same ones the app has. `yelling-toad-cli schema` lists them all.

## Text or JSON

On a terminal you get readable text. When the output is piped or redirected you get JSON, which is easier for scripts. Force one or the other with `--json` or `--no-json`.

Results go to standard output. Progress, notes and errors go to standard error, so a pipe such as `yelling-toad-cli issues latest | jq` always carries clean data.

During a crawl in JSON mode, the tool prints one event per line, ending with a `finished` event that holds the totals and issue counts.

## Fail a script when issues are found

Add `--fail-on` with `error`, `warning` or `notice`. When the crawl finishes and finds an issue of that severity or worse, the tool exits with code 6. The crawl is still saved, so you can read it afterwards.

```bash
yelling-toad-cli crawl https://example.com --fail-on error
```

In a nightly job, this makes the job fail only when there is something to fix.

## Exit codes

| Exit | Meaning |
| --- | --- |
| 0 | Success. |
| 1 | The crawl failed, rendered mode could not start, a file could not be written, or an unexpected error. |
| 2 | A mistake in the command, or a crawl that cannot be resumed. |
| 3 | No crawl matches the id, or the start of the id matches more than one. |
| 4 | Busy: a crawl is already running, or the app is open on the same data folder. |
| 5 | The crawl's data is damaged, missing, or from a newer version. |
| 6 | The crawl finished and `--fail-on` found issues of that severity or worse. |
| 130 | Paused with Ctrl+C. The crawl can be resumed. |

## Full reference

Every command, flag, event and error code is in the [full command line reference](https://github.com/areimel/yelling-toad-website-scanner/blob/main/docs/guides/cli.md).
