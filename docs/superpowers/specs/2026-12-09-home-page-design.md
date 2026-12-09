# Home page: Actions, Recents, App News

## Context
Home (`renderer/shell/Home.tsx`) is the template's leftover sheet index: a title and a numbered list of the two sheets. It is hidden behind Ctrl/Cmd+Shift+H, and the app opens on Crawls. We want Home to be the place you land: start a crawl, pick up recent work, and see what changed in the app.

What the user decided:
- **Home is the landing screen.** `START_ROUTE` becomes home, and Crawls stays the full list.
- **App News is bundled at build time and backed by an update check.** Main makes one GitHub request when the app starts.
- **Actions** has four parts: an inline start form, "Resume last crawl", shortcut tiles, and "Crawl again" for a recent site.
- **The sheet index is removed.**

## Approaches considered
1. **Recommended (my call): a Home folder in the shell plus extracted shared pieces.** Home lives in `renderer/shell/home/`, split one file per section. The start form, the start/resume logic and the crawl-list helpers move out of the two apps so that Home, Crawls and Crawler share them.
2. **Make Home a registered app (a sheet).** This would give it a sheet number and a rail entry, but Home is not a record workspace and would break the "sheet = record app" model.
3. **Leave the code where it is and import Crawler/Crawls internals from the shell.** This is less churn, but the shell would reach into apps, and start/resume logic would end up copied three times.

## Design

### Layout (frontend-design: keep the drafting-sheet identity, put the boldness in one place)
The existing drafting-grid background and the ruled sheet stay. The one bold element is the start form, set like a drafting title block: a large address field in Barlow Condensed with the mode switch and a Start button.

```
┌ Yelling Toad ─────────────────────────────── A free website crawler for SEO audits ┐
│ ┌─ Start a crawl ─────────────────────────────────────────────┐ ┌─ App news ─────┐ │
│ │ [ https://example.com                        ] (Raw|Rendered) [Start] │ ⓘ 0.2.0 is out │ │
│ │ ■ Paused  example.com · 1,204 URLs               [Resume]   │ │   [Get it]     │ │
│ │ [All crawls ^1] [Settings ^,] [Data folder] [Shortcuts ?]   │ │ 0.1.0  9 Dec   │ │
│ ├─ Recent crawls ──────────────────────── See all crawls ─────┤ │ First demo     │ │
│ │ ● Done    example.com   842 URLs  31 issues  2 h ago  Crawl again │ │ Crawl engine,… │ │
│ │ ■ Paused  shop.test     1,204     —          9 Dec   Resume│ │ Release notes  │ │
│ │ … (5 newest)                                                │ │ …(4 newest)    │ │
│ └─────────────────────────────────────────────────────────────┘ └────────────────┘ │
```

- **Columns:** at 1100 px and wider, the main column is about 2fr and News about 1fr. Below that, everything stacks in the order Actions, Recents, News. The window minimum is 960 px.
- **Section heads:** these use the existing `SectionHead` component (with its `end` slot for "See all crawls"). Recents uses `Ledger`/`LedgerRow` with `StatusDot` (via `crawlStatusTone`/`crawlStatusLabel`). Tiles are `Button variant="quiet"` with a `Kbd` hint from the command table (`keyFor`), never hard-coded. News uses plain ruled `<ol>` rows with `Button variant="link"`.
- **Copy:** sentence case, no capitalised eyebrows, no arrows. Empty Recents reads "No crawls yet. Enter an address above to start one." Motion: none beyond the existing hover and focus states.
- **Running crawl:** if any record is `running`/`analysing`, the form is disabled and the resume strip becomes "Crawling example.com" with an Open button. The data comes from the `crawls` collection, so no progress hook is needed. Main refuses a second start anyway.
- **Title and focus:** the title block and document title read "Home" instead of "Sheet index". The rail stays hidden on Home, as today. The address field gets focus on load.

### App News data
- **CHANGELOG.md stays the only source.** Each version gets an optional headline and summary:
  ```
  ## 0.1.0 - 2026-12-09
  **First demo of Yelling Toad**
  A free desktop crawler for SEO audits: crawl, inspect issues, export CSV.

  - bullets…
  ```
- **The parser moves to shared.** `renderer/utils/changelog.ts` moves to `shared/changelog.ts`, which is pure and needed by main. `ChangelogEntry` gains `headline` (falls back to `Version X`) and `summary` (falls back to the first bullet). `renderer/utils/changelog.ts` keeps only the `?raw` import and `CHANGELOG`. `AboutSection` keeps working.
- **New pure helpers in `shared/release.ts`:**
  - `VERSION_RE` (strict semver, at most 40 characters).
  - `compareVersions(a, b)`.
  - `releaseUrl(version)`, which builds `${brand.links.source}/releases/tag/v${version}`.
  - My call: GitHub tags `vX.Y.Z`. The repo has **no tags yet**, so the 0.1.0 link will 404 until a release is published. This is flagged in the summary.
- **New channel `links:open-release` (`invoke<[version: string], void>`).**
  - The validator is a string of at most 40 characters that matches `VERSION_RE`.
  - Main builds the URL with `releaseUrl` and opens it through the existing `openExternalHttps` (`electron/features/links.ts`).
  - The page never supplies a URL.

### Update check (main only; CSP untouched)
- **Setting:** `checkForUpdates: boolean`, default **on** (my call), with a heal line in `shared/settings.ts` and a Switch in the Behaviour section of `SettingsScreen.tsx`.
- **Pure core, `electron/features/updateCheckCore.ts`.** `parseLatestRelease(json)` reads `tag_name` only: strips the `v`, checks `VERSION_RE`, and clips `name` to 120 characters. `updateState(current, latest)` returns `{state: "off"|"checking"|"current"|"available"|"failed", latest?: {version, name}}`.
- **Fetch, `electron/features/updateCheck.ts`.**
  - It makes one global `fetch` of `https://api.github.com/repos/<owner>/<repo>/releases/latest` (built from `brand.links.source`) on `app:ready`, with an 8 s `AbortSignal.timeout`, response size capped, and no retry.
  - The result is kept in memory.
  - It is skipped when the setting is off or the app is not packaged. Dev and e2e never hit the network, unless the `APP_UPDATE_CHECK=1` dev override is set.
- **Channel:** `app:update-status` (`invoke<[], UpdateStatus>`) in `shared/ipc/app.ts`. Home's News shows "Version X is available" with a Get it button, which goes through `links:open-release`.

### Shared pieces to extract (DRY; each would otherwise be in 2–3 places)
| Piece | From | To | Users |
|---|---|---|---|
| `StartForm` (+ `className`, CSS `start-form-*`) | `renderer/apps/crawler/StartForm.tsx` | `renderer/components/crawl/StartForm.tsx` | TopBar, Home |
| `useCrawlActions()` → `{start(url, mode), resume(crawl)}` (invoke, navigate to crawler, toast on error) | `CrawlerApp.tsx:47-54`, `CrawlsApp.tsx` resume | `renderer/hooks/useCrawlActions.ts` | Crawler, Crawls, Home (form, Crawl again, Resume) |
| `useNow(ms)` | `CrawlsApp.tsx` interval | `renderer/hooks/useNow.ts` | Crawls, Home |
| `sortCrawls`, `canResume`, `canDelete`, `crawlDuration`, `startedLabel` | `apps/crawls/crawlsModel.ts` | `shared/crawl/crawlRecord.ts` (pure; tests move) | Crawls, Home |
| `isActive(status)` (running/analysing) | new | `shared/crawl/crawlRecord.ts` | Home; `canDelete` uses it |

`renderer/components/crawl/` is not `common/`, so it needs no styleguide sheet.

### New Home files (`renderer/shell/home/`, each under 150 lines)
- `Home.tsx`: the layout and the `useCollection("crawls")` read.
- `HomeActions.tsx`: the form, the resume or running strip, and the tiles.
- `HomeRecents.tsx`: the 5 newest crawls as Ledger rows (Open / Resume / Crawl again).
- `HomeNews.tsx`: the update notice and the 4 newest changelog entries.
- `homeModel.ts` (pure): `recentCrawls(items, n)`, `resumeCandidate(items)` (the newest resumable crawl), `activeCrawl(items)`, `HOME_TILES` (command id, label, action key), `newsEntries(entries, n)`.
- `home.css`: the `.home-*` rules from `shell.css`, minus the old `.sheet-*` rules, which are deleted.
- `tests/shell/homeModel.test.ts`.

## Execution: TODO list and subagents
I coordinate the work, review each diff, run the gates, and make every commit (paths staged explicitly). Agents never commit.

| # | Task | Agent | Depends on |
|---|---|---|---|
| T1 | `shared/changelog.ts` (headline/summary) + `shared/release.ts` + CHANGELOG 0.1.0 headline; move tests | Haiku | — |
| T2 | Extract `StartForm`, `useCrawlActions`, `useNow`, `shared/crawl/crawlRecord.ts`; refactor CrawlerApp/TopBar/CrawlsApp; move tests | Sonnet | — |
| T3 | `links:open-release` + `app:update-status` + updateCheckCore/updateCheck + setting + switch + tests | Sonnet | T1 |
| T4 | Home folder (components, model, CSS, tests); START_ROUTE → home; title block "Home"; delete the sheet index and its CSS/model helpers (`nextSheetIndex`/`sheetNumber`, if they become unused) | Sonnet (frontend-design brief) | T2, T3 |
| T5 | Update `tests/router.test.ts`, `tests/shellModel.test.ts`, `e2e/smoke.spec.ts` (Home first; Crawls via the "All crawls" tile), and other e2e specs whose `launch()` without a link expects Crawls; `scripts/capture.mjs` comment | Haiku | T4 |
| T6 | Docs: CLAUDE.md (start route, layout, channels, update check, known gaps), CHANGELOG "Unreleased" entry, PRD note | Haiku | T4 |
| T7 | Screenshot captures (light and dark, empty and with crawls after a fixture crawl, 960 and 1680 widths) for review | Haiku | T4 |
| T8 | Code review of the branch (bugs, CLAUDE.md rules, DRY, file sizes) | Sonnet (code-reviewer) | T5 |

That is 8 agents in total. T2 and T3 run in parallel (no shared files), as do T5, T6 and T7.

Commits (each passes `pnpm typecheck && pnpm test`, checked by exit status):
1. `Shared: parse changelog headlines and add release helpers` (T1)
2. `Crawl: share the start form, start/resume actions and crawl list helpers` (T2)
3. `Main: open release notes and check for a newer version` (T3)
4. `Shell: turn Home into the landing screen with actions, recents and news` (T4 + T5)
5. `Docs: describe the new Home screen` (T6), plus any review fixes as a separate commit.

## Verification
- After each task: `pnpm typecheck; echo $?` and `pnpm test; echo $?`.
- After T4/T5: `pnpm build`, then `pnpm test:e2e`. Both store backends run the smoke spec.
- Captures: `node scripts/capture.mjs --out home.png --empty`, plus a fixture crawl followed by `--link yelling-toad://home` to see Recents filled. Check the update notice with a stubbed state in a unit test, not a live request.
- By hand in `pnpm dev`:
  - Start from Home, which lands in the crawler on the new crawl.
  - Pause, go home (Ctrl+Shift+H), and Resume from the strip.
  - Crawl again from Recents.
  - Release notes opens the browser to the tag URL.
