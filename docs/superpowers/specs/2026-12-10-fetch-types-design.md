# Choose what a crawl fetches: design

Date: 2026-12-10. Status: approved by the owner.

## Context

A crawl of a WordPress site (bemarketing.com) is slowed by requests for every image, stylesheet and script each page references: today the engine fetches every `img`/`css`/`js`/`iframe` target at any depth and every link target whatever its extension. The change makes pages the default and everything else opt-in.

Decided with the owner:

- Checkboxes on the start form (Home and the crawler top bar) and in Settings > Crawling; the last choice is remembered.
- Pages always (shown ticked and locked). Opt-in, all off by default: PDFs, Images, CSS, JS, Videos, Fonts, plus a typed "Other extensions" field (comma separated, e.g. `zip, docx`).
- "Image missing alt text" is still reported when Images is off.

## Approach

The choices are ordinary crawl settings (remembered, shared with the CLI), mapped into `CrawlConfig.fetchTypes` and applied where the engine already decides whether a link target is wanted. `crawl:start` keeps taking only `{url, mode}`. Alternatives dropped: passing the choice in `crawl:start` (a second source of truth beside settings, new IPC surface), and filtering after the fetch by content type (the request is the cost we are removing).

Names: `fetchTypes` everywhere. `fetch` and `scope` already mean other things in `pagePipeline.ts` and `urlNorm.ts`.

### Behaviour

- **Classifying a target before any request** (`classifyTarget(linkType, url)`): link type `img` is image, `css` is css, `js` is js. Anchors, iframes, canonicals, redirects and meta refresh go by the address's extension, from one table. No extension, or one in no table, is a page.
- **Wanted** when its class box is on, or its extension is in the typed list. Known non-page extensions with no box (zip, docx, mp3, ...) are fetched only when typed. Applies to internal and external targets; the existing depth, nofollow and `checkExternal` rules still apply on top. The start URL is always fetched.
- **Not wanted:** today's path for depth-limited URLs: recorded, marked skipped with reason "limit", held, and revived if a later link wants it. New: the skipped row gets a `kind` hint, so unfetched images are listed in the Images view (blank status and size) and `img_missing_alt` fires unchanged.
- **Old crawl files** have no `fetchTypes` in `meta.config`; a saved config is healed on read to "everything on" so a paused crawl resumes as it began.

### Limits to state in the UI hints and docs

- Videos and Fonts only cover files reached by a link, iframe or redirect. The extractor does not read `<video>`, `<source>`, font preloads or CSS `url()`; adding that is a separate change.
- A PDF or other file whose address has no telling extension is still fetched once.
- With a type off: no large-image check, and no broken, slow or redirect checks for those files (a broken link to an unfetched PDF is not reported).
- Unfetched files still count in "crawled" totals and show in Response codes with a blank status.
- The top bar's boxes show the saved settings, not the settings of the crawl on screen.
- CLI boolean flags can only switch a type on (as `--subdomains` today).

## Approaches considered

1. **Crawl settings mapped into the crawl config (picked).** One source of truth, remembered between crawls, shared with the command line tool, no new IPC surface.
2. **Pass the choice in `crawl:start`.** Per-crawl without touching settings, but a second source of truth beside the settings and a wider channel from the untrusted page.
3. **Filter after the fetch by content type.** Exact for files with no telling extension, but the request is the cost being removed.

## Left to the builder

The exact extension tables, the wording of labels and hints, and the layout of the row inside the existing design tokens.
