# Command line tool

The `yelling-toad` command line tool runs the same crawl engine as the app and reads the same data folder. A crawl started from the command line appears in the app's Crawls list, and the app's crawls can be listed, read, exported and deleted from the command line. Use it from scripts, scheduled jobs and AI agents, or to crawl without opening a window.

The code is in `cli/`. The tool runs on plain Node. The one exception is rendered mode, which starts Electron for its hidden browser windows.

## What it is and how to run it

Build the bundles once from the checkout:

```bash
pnpm build:electron
```

This writes `dist-electron/cli.js` among the other bundles. Then run the tool either way:

```bash
pnpm cli crawl https://example.com
node dist-electron/cli.js crawl https://example.com
```

The examples in this guide use `yelling-toad`, the name the tool prints in its own help when run from a source checkout. The installed package (the `.deb`) names the command `yelling-toad-cli`, because `yelling-toad` there is the app; its wrapper sets `YELLING_TOAD_BIN=yelling-toad-cli` and every hint the tool prints uses that name (a value that is not a plain lowercase command name is ignored). From a checkout, put `pnpm cli` or `node dist-electron/cli.js` in its place. Both `pnpm cli <args>` and `pnpm cli -- <args>` work: pnpm passes the `--` on, and the tool drops one `--` when it is the first argument. A `--` anywhere else ends the flags, so what follows it is a plain argument (`crawl` refuses an address that starts with `-`).

The installed app ships the same tool. How it is installed, and what it is called there, is in [cli-packaging.md](cli-packaging.md).

The tool uses `node:sqlite`, so it needs a Node that has it. The project runs it on Node 24, the version CI uses.

Help is built from the same command table that parses the arguments:

- `yelling-toad help` lists the commands and the global options.
- `yelling-toad help <command>` or `yelling-toad <command> --help` shows one command's arguments, options and examples.
- `yelling-toad --version` prints the version. With `--json` (`--version --json`) it prints `{"version": "..."}`.
- `yelling-toad help --json` prints the same command structure as `schema`, for all commands or, with a name, for one.

## Quick start

```bash
yelling-toad crawl https://example.com --max-urls 500 --export site.csv
yelling-toad issues latest
yelling-toad rows latest --view titles --filter title_missing
yelling-toad export latest --view response --filter 4xx -o broken.csv
```

The first command crawls up to 500 internal URLs, saves the crawl, and writes the internal view to `site.csv`. Output from a crawl piped or redirected looks like this:

```
example.com  raw  crawl 0c0c7c70620068a4
Status: running
Crawled 0 of 1 URLs (0%), 0/s, ETA -, errors 0, 0:00
Status: analysing
Status: done
Done in 2 s: 42 URLs, 6 errors, 15 warnings, 20 notices
Next: yelling-toad issues 0c0c7c70   |   yelling-toad export 0c0c7c70 -o site.csv
```

Progress and notes go to stderr; the result line and the `Next:` line go to stdout. In a terminal, a progress bar replaces the `Crawled ...` lines. With `--export`, text output adds `Exported <n> rows to <path>` after the result line (`... to stdout` on stderr for `--export -`); the JSON `finished` event carries `export: {file, rows}`.

`issues` prints each severity with its issues and the URL count of each:

```
Errors (5 issues, 6 URLs)
Issue                           URLs  Id
Internal client error (4xx)        1  status_4xx
Internal server error (5xx)        1  status_5xx
Redirect loop                      2  redirect_loop
Links to broken internal pages     1  broken_internal_link
Title missing                      1  title_missing

6 errors, 15 warnings, 20 notices

See the URLs:
  yelling-toad rows 0c0c7c70 --view response --filter status_4xx
```

`rows` prints one page of a view:

```
Address    Title  Title length  Titles  Indexable  Indexability  H1
/no-title                    0       0  Yes        Indexable     No title

Rows 1-1 of 1
```

## For AI agents and scripts

### Output

- **Results go to stdout, everything else to stderr.** Progress, notes, warnings and errors never mix into the result, so `yelling-toad ... | jq` always reads clean data.
- **JSON is the default when stdout is not a terminal.** `--json` forces it in a terminal; `--no-json` forces text when piped.
- **One document per command.** `list`, `show`, `issues`, `rows`, `url`, `config`, `schema`, `delete` and `export` print one JSON document each. `crawl` and `resume` print one event per line (NDJSON); see below. `export -o -` writes the exported rows themselves to stdout and nothing else there.
- **Warnings.** In JSON mode a warning is one line on stderr: `{"warning":{"message":"..."}}`.
- **Errors.** In JSON mode an error is one line on stderr, then the process exits with the code in the tables below:

  ```json
  {"error":{"code":"NOT_FOUND","message":"No crawl has the id '0c0'","hint":"Type at least 4 characters of the id, or `latest`."}}
  ```

  `code` is stable; match on it. `message` and `hint` are for people and may change wording. `hint` is omitted when there is none.
- **No prompts.** Only `delete` asks a question, and only on a terminal. Without a terminal, or in JSON mode, it refuses unless `--yes` is given. No command waits for input otherwise.
- **Colour and progress.** Stdout never carries colour in JSON mode; stderr may, on a terminal. `--no-color` and a non-empty `NO_COLOR` turn colour off. The progress bar appears only on a terminal, and `--no-progress` or `--quiet` turns it off.

### The crawl event stream

`crawl` and `resume` write these events to stdout in JSON mode. Every line has an `event` field.

| Event | When | Fields |
| --- | --- | --- |
| `started` | First, once the crawl file is open. | `crawlId`, `url`, `mode`, `file`, `config`; `resumed: true` on resume |
| `progress` | At most once a second. | `crawlId`, `status`, `crawled`, `queued`, `discovered`, `percent`, `perSecond`, `etaSeconds`, `errors`, `issues`, `elapsedMs` |
| `status` | Each status change. | `status` |
| `log` | Only with `--verbose`: the crawl's own log lines. | `level` (`info`, `warn`, `error`), `msg` |
| `outputs` | Before `finished`, when the crawl ended `done` or `stopped` and made outputs (see [Outputs](#outputs)). | `crawlId`, `dir`, `entries` (each `{id, kind, formats, files, options, state, errors, createdAt, crawlStatus, urlCount}`) |
| `finished` | Last, when the crawl ends. | `status`, `crawlId`, `file`, `durationMs`, `totals`, `issues`; `export: {file, rows}` with `--export` |

One real line of each, with the host replaced by `example.com`:

```json
{"event":"started","crawlId":"3edc30513712a0b0","url":"https://example.com/","mode":"raw","file":"/home/you/.config/Yelling Toad/crawls/3edc30513712a0b0.db","config":{"concurrency":5,"delayMs":0,"respectRobots":true,"userAgent":"Mozilla/5.0 (compatible; YellingToad/1.0; +https://github.com/areimel/yelling-toad-website-scanner)","maxUrls":60,"maxDepth":0,"checkExternal":true,"followNofollow":false,"subdomains":false,"timeoutMs":20000,"renderWaitMs":2000,"fetchTypes":{"pdf":false,"image":false,"css":false,"js":false,"video":false,"font":false,"extensions":[]}}}
{"event":"status","status":"running"}
{"event":"log","level":"warn","msg":"Could not read https://example.com/robots.txt after 3 tries; crawling it without robots rules"}
{"event":"progress","crawlId":"3edc30513712a0b0","status":"running","crawled":41,"queued":1,"discovered":42,"percent":97,"perSecond":0,"etaSeconds":null,"errors":3,"issues":29,"elapsedMs":252}
{"event":"status","status":"analysing"}
{"event":"finished","status":"done","crawlId":"3edc30513712a0b0","file":"/home/you/.config/Yelling Toad/crawls/3edc30513712a0b0.db","durationMs":1576,"totals":{"discovered":42,"crawled":42,"internal":37,"external":3,"errors":6,"warnings":15,"notices":20},"issues":{"error":6,"warning":15,"notice":20},"export":{"file":"/home/you/site.csv","rows":37}}
```

The `log` line is shown with `--verbose`. Without it, the same warning goes to stderr as `{"warning":{"message":"..."}}`.

A paused crawl ends with `"status":"paused"` in its `finished` event, and an interrupted one with `"status":"interrupted"`. The status values are listed under `statuses` in `schema`.

`totals` counts findings, not distinct things: `errors` is the number of URL and error issue pairs, so a URL with two errors adds two. `crawled` counts every URL found, including files that were recorded but not fetched (images, CSS, JavaScript and the like; see [What a crawl fetches](#what-a-crawl-fetches)), while `internal` and `external` count pages.

### Exit codes

| Exit | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | The crawl failed, rendered mode could not start, a file could not be written, an output (a sitemap or report) could not be made, or an unexpected error. |
| `2` | Usage: an unknown command or flag, a bad value, a crawl that cannot be resumed, or outputs asked of a crawl that has not ended. |
| `3` | No crawl matches the id, or a prefix matches more than one. |
| `4` | Busy: a crawl is already running, or the app is open on the same data folder. |
| `5` | Data problem: the crawl file is damaged, missing, or from a newer version. |
| `6` | The crawl finished and `--fail-on` found issues of that severity or worse. |
| `130` | Paused or interrupted by a signal (Ctrl+C), or because the reader of the output went away; the crawl can be resumed. No error is printed. |

### Error codes

| Code | Exit | When |
| --- | --- | --- |
| `USAGE` | 2 | An unknown command or flag, a value outside its choices, a flag that does not apply (`--export` options without `--export`, config flags on `resume`), a non-http(s) address. |
| `NOT_RESUMABLE` | 2 | `resume` on a crawl that is not paused or interrupted. Its hint: start a new crawl instead. |
| `NOT_FOUND` | 3 | No crawl matches the id; `latest` with no crawls; a URL that is not in the crawl (`url`). |
| `AMBIGUOUS_ID` | 3 | A prefix matches more than one crawl. |
| `ALREADY_RUNNING` | 4 | A crawl is running (the app's or another command's), including `delete` or `resume` of that crawl. |
| `APP_RUNNING` | 4 | `crawl`, `resume` or `delete` while the app is open on the same data folder. |
| `DATA_DAMAGED` | 5 | The crawl file is damaged. |
| `DATA_NEWER` | 5 | The crawl file was written by a newer version of the app. |
| `DATA_MISSING` | 5 | The crawl's record exists but its file does not. |
| `CRAWL_FAILED` | 1 | The crawl failed. Run again with `--verbose` for its log. |
| `NOT_FINISHED` | 2 | `outputs --make` on a crawl that is not `done` or `stopped`. Only a finished crawl can make outputs. |
| `OUTPUTS_FAILED` | 1 | The builder failed (a full disk, a read-only folder). The entries are recorded `failed` in the manifest. |
| `PDF_UNAVAILABLE` | 1 | The PDF report could not be printed (no Electron, or the print failed). A warning with this hint is printed; the other outputs were made and the exit code is 1. |
| `RENDER_UNAVAILABLE` | 1 | Rendered mode could not find or start Electron. See [Rendered mode](#rendered-mode). |
| `WRITE_FAILED` | 1 | A file could not be written: `export -o` or `--export` to a folder that does not exist or is not writable, or the data folder is read-only or full. Its hint says to check the folder. |
| `INTERNAL` | 1 | An unexpected error. Its hint asks for a bug report. |
| `FAIL_ON` | 6 | The `--fail-on` threshold was met. The crawl is saved. |

Exit code 130 has no error code: no error object is printed, and `schema` lists it under `exitCodes` only. The pause or interrupt message goes to stderr.

### Discovery with `schema`

`yelling-toad schema` prints one JSON document that describes everything else: the commands with their flags, defaults and ranges; the global options; the views with their columns and filters; the issue catalogue (each issue with its severity, group, view and whether it is found live or after the crawl); the issue groups and severities; the thresholds; the crawl statuses (with `resumable` and `final`); the modes; the error codes; and the exit codes. Its top level has `schemaVersion` (currently `1`). A field added later does not change the version; a change of meaning does.

Use it to find the values of `--view`, `--filter` and `--sort`. Those choices are not repeated in `help` when there are more than four.

### Crawl ids and other conventions

- A crawl id is 16 hex characters (`list --json` prints all of them; the text output shows the first eight). Any unique prefix of at least 4 characters works, and so does `latest`, which is the most recently started crawl. A prefix that matches two crawls is `AMBIGUOUS_ID` (exit 3).
- `--data-dir <dir>` runs the tool on another data folder, for an isolated run or a test. Read commands never create a data folder: `list` on a folder that does not exist prints an empty list and leaves no trace.
- Addresses without a scheme get `https://`. Only http and https are accepted.

## Commands

| Command | Summary |
| --- | --- |
| `crawl <url>` | Crawl a site and save the results. |
| `resume <id>` | Resume a paused or interrupted crawl. |
| `outputs <id>` | List a crawl's outputs (sitemaps and reports), or make them with `--make`. |
| `list` | List the saved crawls, newest first. |
| `show <id>` | Show a crawl: status, settings, totals and issue counts. |
| `delete <id>` | Delete a crawl and its data. |
| `issues <id>` | List the issues a crawl found, with counts. |
| `rows <id>` | Print one page of a view's rows. |
| `export <id>` | Export every row of a view to CSV, JSON or JSON lines. |
| `url <id> <address>` | Show one URL in full: fields, headers, issues, redirect chain. |
| `config` | Show the effective crawl settings and where each came from. |
| `schema` | Print views, columns, filters, issues, statuses, error and exit codes as JSON. |
| `help [command]` | Show help for the CLI or one command. |

### Global options

These go before or after the command.

| Option | Meaning |
| --- | --- |
| `--json` | Print JSON (the default when stdout is not a terminal). |
| `--no-json` | Print text even when stdout is not a terminal. |
| `--no-progress` | No progress bar. |
| `--no-color` | No colours (also `NO_COLOR=1`). |
| `-q`, `--quiet` | Only results and errors. |
| `--verbose` | Also print the crawl's log. |
| `--data-dir <dir>` | The data folder. Default: `YELLING_TOAD_DATA_DIR`, else the app's data folder. |
| `-h`, `--help` | Show help. |
| `--version` | Print the version. |

### crawl

```
yelling-toad crawl <url> [options]
```

Starts a crawl, saves it, and runs it to its end. The address is `<url>`, and `https://` is added when there is no scheme. The crawl's settings come from its flags, then the app's settings, then the defaults; `config` shows which applies to each value. The crawl is saved as a record and a crawl file, and nothing is written if the crawl never starts.

| Option | Default | Meaning |
| --- | --- | --- |
| `--mode <raw\|rendered>` | `raw` | `raw` fetches the HTML; `rendered` also renders each page in a hidden browser. See [Rendered mode](#rendered-mode). |
| `--name <text>` | the host | A name for the crawl. |
| `--concurrency <n>` | `5` | Requests in flight at once (1..20). |
| `--delay <ms>` | `0` | Delay between requests to one host (0..10000 ms). |
| `--max-urls <n>` | `0` | Stop after this many internal URLs (0..10000000; 0 means no limit). |
| `--max-depth <n>` | `0` | Follow links this many clicks from the start (0..1000; 0 means no limit). |
| `--timeout <ms>` | `20000` | Per-request timeout (1000..120000 ms). |
| `--render-wait <ms>` | `2000` | Rendered mode: wait after load (0..30000 ms). |
| `--user-agent <text>` | the app's | The User-Agent header (at most 200 characters). |
| `--no-robots` | off | Ignore robots.txt. |
| `--no-external` | off | Do not check external links. |
| `--follow-nofollow` | off | Follow links marked nofollow. |
| `--subdomains` | off | Treat subdomains of the start host as internal. |
| `--pdfs`, `--images`, `--css`, `--js`, `--videos`, `--fonts` | off | Also fetch files of that type. Each can only switch a type on; one switched on in `settings.json` stays on. See [What a crawl fetches](#what-a-crawl-fetches). |
| `--extensions <list>` | none | Also fetch files with these extensions, comma separated (`zip, docx`; at most 50 entries of 1 to 10 letters or digits). Invalid entries are dropped with a warning. `--extensions ""` clears a list set in `settings.json`. |
| `--sitemap` | off | When the crawl ends, write a sitemap. See [Outputs](#outputs). |
| `--sitemap-formats <list>` | `xml, md` | Sitemap formats, comma separated: `xml`, `md`, `csv`, `json`. |
| `--sitemap-all` | off | Also list non-indexable pages in the Markdown, CSV and JSON sitemaps (`sitemap.xml` only ever lists indexable pages of the site's own origin). |
| `--report-md` | off | When the crawl ends, write a Markdown report. |
| `--report-pdf` | off | When the crawl ends, write a PDF report. Needs Electron (it prints through the render host; see [Rendered mode](#rendered-mode)). |
| `--export <file>` | none | When the crawl ends, export a view to this file (`-` for stdout; that needs text output, so add `--no-json`, and cannot be combined with JSON events). |
| `--view <id>` | `internal` | The view to export with `--export`. |
| `--format <csv\|json\|jsonl>` | `csv` | The format of `--export`. |
| `--fail-on <error\|warning\|notice>` | none | Exit with code 6 when the crawl finds an issue of this severity or worse. |

`--view` and `--format` need `--export`. `--export -` puts the export on stdout, so it needs text output: give a file, or add `--no-json` when stdout is piped (JSON is on by itself when stdout is not a terminal).

Ctrl+C pauses the crawl; see [Progress, pause and resume](#progress-pause-and-resume).

JSON result: the `finished` event (see above).

```bash
yelling-toad crawl https://example.com --max-urls 500 --export site.csv
yelling-toad crawl https://example.com --json --fail-on error
yelling-toad crawl https://example.com --no-json --export - --view response --format jsonl > responses.jsonl
```

### resume

```
yelling-toad resume <id>
```

Carries on a paused or interrupted crawl with the settings it started with. The start address, mode and settings come from the crawl file; `resume` does not take the config flags, and says so if they are given. A resumed crawl prints the same events as `crawl`, with `"resumed": true` in `started`.

`resume` takes no options. JSON result: the `finished` event.

### outputs

```
yelling-toad outputs <id> [--make [--sitemap] [--sitemap-formats <list>] [--sitemap-all] [--report-md] [--report-pdf]]
```

Without `--make`, lists what the crawl's outputs folder holds (its `manifest.json`): one entry per kind, `report` and `sitemap`, with formats, files and state (`pending`, `ready`, `partial`, `failed`). It only reads, so it works while the app is open. JSON result: `{ "crawlId", "dir", "entries" }`.

With `--make`, builds the outputs from the crawl file: the same sitemaps and reports the app makes, with the flags above. With none of them given it uses the Output choices in `settings.json` (`outputReportMd`, `outputReportPdf`, `outputSitemap`, `outputSitemapFormats`, `outputSitemapAll`). Nothing chosen is `USAGE`; an output flag without `--make` is `USAGE`. Only a `done` or `stopped` crawl can make outputs (`NOT_FINISHED`). It is a write command: refused with `APP_RUNNING` while the app is open on the data folder and `ALREADY_RUNNING` while any crawl runs, and it holds `crawl.lock` while it builds. Making an output again replaces that kind's files. JSON result: one line, the `outputs` event `{ "event": "outputs", "crawlId", "dir", "entries" }`; text mode prints a line per entry and the folder.

### list

```
yelling-toad list
```

Lists the saved crawls, newest first. It reads the crawl list and does not change it. A crawl whose record says `running` or `analysing` while no crawl holds the lock is shown as `interrupted`.

JSON: `{"crawls":[{id, name, startUrl, mode, status, storedStatus, urlCount, issueCount, startedAt, finishedAt, file, missing}]}`. Times are milliseconds since the epoch. `status` is what is shown, `storedStatus` what the record says, and `missing` is true when the crawl file is gone.

### show

```
yelling-toad show <id>
```

Shows one crawl: its record, the status, the settings the crawl used, the totals, the URL count of each view, and the issue counts by severity. The crawl file is the source of the settings and totals, and it is opened read-only, so `show` works while a crawl runs.

JSON: `{crawl, file, status, storedStatus, meta: {startUrl, mode, status, startedAt, finishedAt, elapsedMs, config}, totals, views, issueCounts, distinctIssues}`. `status` is what is shown (`interrupted` for a crawl that says running but has no live lock), `storedStatus` is the record's, and `distinctIssues` counts the issue kinds found.

### delete

```
yelling-toad delete <id> [options]
```

Deletes a crawl's record and its files. It is refused with `ALREADY_RUNNING` while any crawl is running (the app's or another command's), not only the one named, because it rewrites the crawl list.

| Option | Default | Meaning |
| --- | --- | --- |
| `-y`, `--yes` | off | Do not ask. Required when there is no terminal, and in JSON mode. |

On a terminal it asks `Delete <name> and its data? [y/N]`. Without a terminal, without `--yes`, it refuses with `USAGE`.

JSON: `{"deleted":{id, name, startUrl}}`.

### issues

```
yelling-toad issues <id> [options]
```

Lists the issues a crawl found, with counts, in catalogue order. Counts are findings: one per URL and issue.

| Option | Default | Meaning |
| --- | --- | --- |
| `--severity <error\|warning\|notice>` | all | Only issues of this severity. It filters the list, not the totals. |

Post-crawl checks such as duplicate titles and broken links appear only once the crawl has been analysed (see [Known gaps and limits](#known-gaps-and-limits)). The `analysed` field of the JSON says whether they are included.

JSON: `{crawlId, status, storedStatus, analysed, totals: {error, warning, notice}, issueCounts, issues: [{id, label, severity, group, view, count, help}], partial?}`.

### rows

```
yelling-toad rows <id> [options]
```

Prints one page of a view's rows. The rows come in the view's default sort unless `--sort` says otherwise.

| Option | Default | Meaning |
| --- | --- | --- |
| `--view <id>` | `internal` | The view: `internal`, `external`, `response`, `url`, `titles`, `descriptions`, `headings`, `canonicals`, `directives`, `images`. |
| `--filter <id>` | `all` | A filter of the view: a predicate such as `4xx`, or an issue id such as `title_missing`. |
| `--search <text>` | none | Only rows whose text or address contains this (at most 200 characters). |
| `--sort <column>` | the view's | A column of the view. |
| `--dir <asc\|desc>` | the view's | Sort direction. |
| `--offset <n>` | `0` | Rows to skip. |
| `--limit <n>` | `50` | Rows to print (1..500). |

The valid filters and sort columns for each view are listed by `schema`. A filter or sort that is not of the view is `USAGE`, with a hint that names the ones that are.

JSON: `{crawlId, view, filter, search, sort, dir, offset, limit, total, columns: [{id, label, type}], rows: [{id, <column>: value}]}`. `id` is the URL's id, which `url` accepts.

### export

```
yelling-toad export <id> [options]
```

Writes every row of a view that matches the filter and search, not only one page. Rows are streamed, so large crawls do not load into memory.

| Option | Default | Meaning |
| --- | --- | --- |
| `--view <id>` | `internal` | The view, as for `rows`. |
| `--filter <id>` | `all` | The filter, as for `rows`. |
| `--search <text>` | none | As for `rows`. |
| `--format <csv\|json\|jsonl>` | `csv` | The file format. `json` is one array of objects; `jsonl` is one object per line. |
| `-o`, `--output <file>` | `-` | The file to write. `-` writes to stdout. |

A file is written under a temporary name and renamed into place, so a failed export leaves no partial file. An explicitly named file is overwritten. A relative path is taken from the current folder, and its folder must exist. CSV starts with a UTF-8 byte order mark, so spreadsheets read the accents correctly, and cells that begin with `=`, `+`, `-`, `@`, a tab or a carriage return get a `'` in front.

JSON result for a file: `{crawlId, view, filter, format, file, rows}`. With `-o -` there is no result object: stdout carries the data only.

### url

```
yelling-toad url <id> <address> [options]
```

Shows one URL in full: its fields, the indexability reason, its issues, its redirect chain and its response headers. `<address>` is the full address, a path on the crawl's site such as `/about`, or the URL's numeric id from `rows`.

| Option | Default | Meaning |
| --- | --- | --- |
| `--links <inlinks\|outlinks\|images>` | none | Also list its inlinks, outlinks or images. Up to 500 rows. |

JSON: `{crawlId, url, issues, links?: {kind, total, rows}}`.

### config

```
yelling-toad config [options]
```

Shows the crawl settings that a `crawl` with the same flags would use, and where each value came from: a flag, the app's `settings.json`, or the default. The options are the config flags of `crawl`, listed above under [crawl](#crawl) except `--mode`, `--name` and the export options.

JSON: `{dataDir, settingsFile: {path, source, warning?}, settings: [{key, flag, value, source}], config}`. `source` is `flag`, `file` or `default`. `config` is what the worker receives.

### schema and help

`schema` prints the document described under [Discovery with schema](#discovery-with-schema). `help [command]` prints the text help. Help always goes to stdout as text, even when piped.

## Progress, pause and resume

**Progress.** In a terminal, a progress bar on stderr shows the crawled count, the rate and the time left. When stderr is not a terminal, a `Crawled ... of ... URLs` line prints about every five seconds. In JSON mode, `progress` events print at most once a second.

The percentage is the crawled count over the discovered count. Discovered grows as links are found, so the percentage can move back as well as forward.

**Ctrl+C.** The first Ctrl+C (or a SIGTERM) pauses the crawl. No new requests start, requests already in flight get five seconds, and the crawl is saved as `paused`. The command prints `Paused. Resume with: yelling-toad resume <id>` and exits with 130.

A second Ctrl+C kills the crawl's worker at once. The crawl is saved as `interrupted`, which is also resumable, and the command exits with 130. The help text says a second Ctrl+C "stops at once", but the crawl is not saved as `stopped`: that is a final status the CLI never writes.

**Ctrl+C before the crawl starts.** Nothing is saved, and the tool prints `Interrupted before the crawl started; nothing was saved.`

**Ctrl+C during `--export`.** The crawl itself is complete, but the tool reports that the export was interrupted and that what was written is incomplete. With `--export -` that notice is a warning on stderr, shown even with `--quiet`.

**Resume.**

```bash
yelling-toad resume latest
```

A resumed crawl continues from its saved queue, fetches the URLs that were in flight again, and runs the end-of-crawl checks when it finishes.

**Killed without Ctrl+C.** If the process dies without a chance to pause (a kill -9, a power cut), the record still says `running`. `list` and `show` display such a crawl as `interrupted` without writing anything. The next `crawl`, `resume` or `delete` corrects the record. The rows the worker had committed stay; the uncommitted ones are fetched again on resume.

**Closing the output early.** If the reader of stdout or stderr goes away (for example `yelling-toad crawl ... | head -3`), the tool stops writing and treats it as a first Ctrl+C: the crawl pauses, the record reads `paused`, the lock is released and the exit code is 130. Resume it with `resume`. A command that only prints (`rows ... | head`) stops quietly with exit 0.

## Outputs

A crawl can make sitemaps and a report when it ends: `crawl --sitemap --sitemap-formats xml,md,csv,json --report-md --report-pdf`, or the same choices in `settings.json` (they are ordinary settings; flags win). A crawl keeps the choices it started with, so `resume` makes them too when the resumed crawl ends `done` or `stopped`; a paused crawl makes none. Files go to `<data folder>/outputs/<crawl id>/` (`sitemap.xml` or `sitemap.xml` plus `sitemap-1.xml...` when split, `sitemap.md`, `sitemap.csv`, `sitemap.json`, `report.md`, `report.pdf`) with a `manifest.json`; the app's Reports sheet reads the same folder. `outputs <id> --make` makes them later for a saved crawl.

The `outputs` event comes after the crawl's analysis and before `finished`. In text mode a line per entry follows the result line. The PDF is printed by the render host, a hidden Electron started on demand (reused when the crawl was rendered). With no Electron, the PDF is skipped: a warning says so with the hint, the Markdown report and sitemaps are still made, the report entry reads `partial` (or `failed` when the PDF was all it had), and the exit code is 1 (`PDF_UNAVAILABLE`). `--fail-on` (6) takes precedence. If the builder itself fails the error is `OUTPUTS_FAILED` and the crawl stays saved.

## Crawl settings

Each setting takes its value from, in order: the flag on the command line, the app's `settings.json` in the data folder, and the built-in default. The tool reads `settings.json` and never writes it. `config` prints the result with the source of each value.

| Setting | Flag | Default |
| --- | --- | --- |
| concurrency | `--concurrency` | 5 |
| delay | `--delay` | 0 ms |
| respect robots.txt | `--no-robots` | on |
| user agent | `--user-agent` | Yelling Toad's own |
| maximum URLs | `--max-urls` | 0 (no limit) |
| maximum depth | `--max-depth` | 0 (no limit) |
| check external links | `--no-external` | on |
| follow nofollow links | `--follow-nofollow` | off |
| subdomains as internal | `--subdomains` | off |
| fetch PDFs, images, CSS, JS, videos, fonts | `--pdfs`, `--images`, `--css`, `--js`, `--videos`, `--fonts` | off |
| fetch other extensions | `--extensions` | none |
| request timeout | `--timeout` | 20000 ms |
| render wait | `--render-wait` | 2000 ms |
| outputs | `--sitemap`, `--sitemap-formats`, `--sitemap-all`, `--report-md`, `--report-pdf` | none |

A value outside its range is clamped to the nearest allowed value, the same way the app does it: `--concurrency 99` runs with 20, `--concurrency 0` with 1, `--delay 99999` with 10000, and `--timeout 5` with 1000. `crawl` and `config` print one warning per clamped flag (`--concurrency 99 is above the limit; using 20`; in JSON mode the `{"warning":{...}}` line on stderr). `help crawl` and `schema` (the flag's `range`) show each range. A damaged or newer `settings.json` gives a warning and the defaults; the file is left alone.

A crawl keeps the settings it started with. They are in the crawl file's `meta` table, and `show <id>` prints them. `resume` uses them and refuses config flags.

## What a crawl fetches

A crawl always fetches pages and the start address. Every other file is opt-in, and all of them are off by default: PDFs, images, CSS, JavaScript, videos and fonts (one flag each), plus any extensions you list with `--extensions`. The same choices are in the app, under the address field and in Settings > Crawling, and they are ordinary settings, so `settings.json` can hold them and `config` shows where each came from. `show` names what a crawl fetches in its Settings line, and the `started` event's `config` has them in `fetchTypes`.

Each link target is classified before any request is made. Image, stylesheet and script links say what they are; links, iframes, canonicals, redirects and meta refresh go by the extension of the address. An address with no extension, or an unknown one, is a page. A file is fetched when its type is on or its extension was listed. Known files with no flag of their own (zip, docx, mp3 and the like) are fetched only when listed. This applies to internal and external targets, on top of the depth, nofollow and external-link settings.

A file that is not fetched is still recorded: it counts in `crawled` and `discovered`, shows in the Response codes view with a blank status, and unfetched images are listed in the Images view with a blank status and size. The "image missing alt text" check still runs for them.

Limits:

- Videos and fonts cover only files reached by a link, an iframe or a redirect. The crawler does not read `<video>`, `<source>`, font preloads or CSS `url()`.
- A file whose address has no telling extension is still fetched once.
- With a type off there is no large-image check, and no broken, slow or redirect checks for those files. A broken link to an unfetched PDF is not reported.
- The flags can only switch a type on. To turn off a type that `settings.json` switches on, change the settings.
- A crawl saved before this option existed resumes as it began, fetching everything.

## Rendered mode

`--mode rendered` makes the raw request first, as `raw` does, because status, headers and redirects always come from it. Then each internal HTML page that answered 2xx is loaded in a hidden browser window, the render wait passes, and the page's rendered HTML is read. Links that only exist after scripts run are found this way.

It is much slower. The app's measurement on its local test site was about 18 times the time of a raw crawl, and it uses at most two hidden windows, whatever the concurrency.

Rendered mode needs Electron. The tool finds it in this order:

1. `YELLING_TOAD_ELECTRON`, a path to the Electron binary.
2. This process, when the tool runs inside Electron.
3. The `electron` package installed in the checkout.

If none is found, the crawl fails with `RENDER_UNAVAILABLE` (exit 1) and a hint. The render windows run in a separate Electron process, the render host, which the tool starts and stops with the crawl. It never shows a window and needs neither a display nor a GPU (it runs Chromium headless with the GPU off), and it accepts only the messages of its protocol. Its browser profile is a temporary folder under a private per-user folder in the OS temp folder (`yelling-toad-render-<uid>`, mode 0700, created and checked by the tool); a profile left behind by a killed run is removed by the next rendered crawl when it is over a day old and no process holds it. If the private folder cannot be trusted (a symlink, another owner, writable by others), the tool uses a fresh temporary folder and cleans nothing.

The render windows keep Chromium's sandbox on. On Linux a development copy often cannot start it, and the crawl then fails:

```
error: Electron exited (SIGTRAP) before it was ready
hint: If Electron cannot start its sandbox (a development copy on Linux: chrome-sandbox must be owned by root with mode 4755, or unprivileged user namespaces allowed), use the installed app, or set YELLING_TOAD_NO_SANDBOX=1 to render without the sandbox. Do that only for sites you trust.
```

`YELLING_TOAD_NO_SANDBOX=1` runs the render windows without the sandbox. The tool then prints a warning on every such crawl. Use it only for sites you trust: the render windows load pages from the crawled site, and the sandbox is what keeps a hostile page inside its window. Where the sandbox can be made to start, leave it on.

A rendered crawl that fails to start leaves no record and no file, as any other crawl that does not start.

## Sharing the data folder with the app

The CLI and the app read and write the same data folder: the crawl list (`crawls.json`), the crawl files (`crawls/<id>.db`) and the settings. The default folder is:

- Linux: `~/.config/Yelling Toad` (or `$XDG_CONFIG_HOME/Yelling Toad` when that is an absolute path).
- macOS: `~/Library/Application Support/Yelling Toad`.
- Windows: `%APPDATA%\Yelling Toad`.

`--data-dir` overrides it, and so does `YELLING_TOAD_DATA_DIR`. Settings > Data > Show data folder in the app opens the app's folder.

Two lock files keep the two apart. Both hold JSON with the pid of the holder, and both are written with owner-only permissions.

- `app.lock` is held by the app for its whole run. It has no crawl id.
- `crawl.lock` is held while a crawl runs, by the app or by the CLI, and names the crawl.

A lock whose pid is no longer running is stale: it is ignored, and replaced when someone takes the lock.

What happens when both are in use:

- **CLI commands while the app is open.** `crawl`, `resume` and `delete` refuse with `APP_RUNNING` (exit 4). The read commands (`list`, `show`, `issues`, `rows`, `export`, `url`, `config`, `schema`) work.
- **CLI commands while a crawl runs anywhere.** `crawl`, `resume` and `delete` refuse with `ALREADY_RUNNING` (exit 4) for that crawl or for any new one. Reads work and show partial results with a note, and JSON carries `"partial": true`.
- **App while a CLI crawl runs.** Start, resume, delete and settings > Data > Reset refuse with the message `A crawl is running in the command line tool. Wait for it to finish, or stop it there.` The app's Crawls list reads `crawls.json` again every two seconds and when its window gets focus, so the list follows the CLI's crawl without a restart.
- **App while the app runs.** A second app on the same folder logs that `app.lock` is held and carries on. The CLI refuses writes, as above.

The CLI reads and writes `crawls.json` only. If the app's store is the SQLite backend, its crawl list is in `yelling-toad.db` and the CLI does not see it. See [Known gaps and limits](#known-gaps-and-limits).

## Known gaps and limits

- **Inlinks and post-crawl issues appear only after analysis.** Inlinks read 0, and duplicates, broken links, redirect chains and loops, broken canonicals and images without alt text are missing, while a crawl runs and while it is paused. `resume` runs the analysis at the end.
- **The percentage is of the discovered URLs**, and the total grows during the crawl.
- **Totals count every URL found**, including files recorded but not fetched (images, CSS and JavaScript among them), in the result line and `crawled`. Use `internal` and `external` for pages.
- **The CLI reads the JSON crawl list only.** The app's SQLite store keeps the list in `yelling-toad.db`, which the CLI does not read.
- **A running CLI crawl is not shown in the app's crawler screen.** The app's Crawls list follows it, but its live progress is not shown there.
- **Raw mode** has the same limits as the app: no proxy, no HTTP/2, no certificate overrides, no cookies, login or custom headers.
- **Not run anywhere yet:** a real terminal with the progress bar, colours and the delete prompt; a crawl of a real site; Windows and macOS (the folders above come from the code, not from a run there).
