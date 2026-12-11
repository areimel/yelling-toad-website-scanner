# Yelling Toad website: rewrite and restyle `website/`

## Context

`website/` is still the Electron template's Astro site: it says "App Template", describes eight demo apps, uses a blue Blueprint palette and shows screenshots of the old app. Nothing in it mentions Yelling Toad. This work turns it into Yelling Toad's public site.

Decided with the owner:

- **Audience and tone:** web developers, SEO specialists and digital marketers. Public-facing, plain language, not overly technical. The app is presented as a ready-to-use beta, without detail on release state.
- **Look:** copy the app. Toad theme, the app's own UI elements.
- **Download:** Linux now (`.deb` and the one-line installer, from GitHub releases); Windows and macOS shown as on the way.
- **Visuals:** in-page HTML/CSS replicas of the app with realistic example data. No screenshots.
- **Docs:** a short multi-page guide (six pages).
- **Comparison:** a side-by-side section against Screaming Frog SEO Spider's free tier.

Not in scope: the app itself, publishing a release, deploying the site, a custom domain, real screenshots.

## Design

**Tokens** (`website/src/styles/global.css`): replace the Vellum/Cyanotype values with Toad soft, light and dark, from `renderer/theme/themes/toad.css`. Add the tokens the app has and the site lacks (`--danger-text`, `--control-border`, `--grid`, `--row-h`, `--select-bar`). Declare the dark block once (it is duplicated today). Keep the site's fluid type scale, spacing names, the theme toggle and `data-theme`. Update `meta.themeColors` to the new `--bg` values.

| | bg | surface | raised | text | muted | line | accent |
|---|---|---|---|---|---|---|---|
| Light | `#dde2c9` | `#eef1de` | `#f8faee` | `#3b3a26` | `#5a5a3c` | `#b9be9c` | `#9a5a12` |
| Dark | `#292b1f` | `#31332a` | `#3a3d2e` | `#d6cfb6` | `#b0ab8e` | `#55593f` | `#d9922e` |

**Type:** Barlow for text, Barlow Condensed 600 for headings, 500 for grid headers, tabs and stat labels, as in the app. Labels are 12px Barlow 500 with a 7px accent square (the app's `.kicker`), sentence case, never uppercase. Mono only inside command blocks.

**The one bold element:** the hero is the app's Home sheet, rebuilt in the page. A drafting-grid ground, a boxed sheet with a 2px ink rule under "Yelling Toad", and the start form with its 2px border, 56px controls and the address in 26px Barlow Condensed, with the Raw/Rendered switch and the "Fetch" row. Directly beneath it, the Issues panel ("the yell") with its three severity sections and 20-segment meters. Everything else on the site stays quiet: hairlines, flat fills, 2px corners, no shadows, no cards-with-gradients.

```
[ Yelling Toad            A free website crawler for SEO audits ]  <- 2px rule
[ h1 + two-line lede                     | Issues          128 ]
[ ┌ https://example.com  Raw|Rendered  ▶ Start crawl ┐ | Errors  12 ▮▮▯▯ ]
[ Fetch ☑Pages ☐PDFs ☐Images ...                    | Warnings 41 ▮▮▮▮▯ ]
[ Download for Linux   Read the docs               | Notices 75 ...    ]
```

**Motion:** none on load. Only hover and focus states, the theme toggle and the copy button, as the app's rule says.

**Replicas** are static, decorative markup (`role="img"` with a text description, inner controls not focusable), built from the site's tokens so they follow light and dark. Example data is a made-up site on `example.com`. Vocabulary (tab names, column labels, issue labels, statuses) comes from the app's real tables.

## Pages

Nav stays Home, Download, Docs, Contact.

- **Home** (`src/pages/index.astro`, copy in `src/config/pages/home.ts`):
  1. Hero as above.
  2. "What it checks": the ten check groups with a few named checks each and the count per severity (40 checks: 6 errors, 15 warnings, 19 notices).
  3. "Read the results": workspace replica (tabs with counts, results grid with a selected row, detail strip), with three short points: ten views, filter/search/sort, CSV export.
  4. "Sites built with JavaScript": Raw and Rendered, one paragraph each.
  5. "Run it your way": queue and schedules; the command line, with one real command in a `CommandBlock`.
  6. "Your data stays on your computer": no account, no licence key, no telemetry; crawls saved locally; one optional check for a new version.
  7. "Compared with Screaming Frog": see below.
  8. Download call to action and the release-updates signup.
- **Download:** Linux `.deb` and one-line installer as today, reworded for people who want to use the app. A "Windows and macOS" block: on the way, with the signup form to hear when. Requirements trimmed to what a user needs; building from source becomes one line linking to the repo.
- **Docs:** index plus six pages: Getting started; Reading the results; Issue checks; Queue and schedules; Command line; Settings and your data. A left-hand list of pages, and "on this page" from the headings.
- **Contact, 404:** reworded only.

**Comparison section.** A table of Yelling Toad against Screaming Frog's free tier, limited to rows that are true of both and checkable: URL limit per crawl, JavaScript rendering, saving and reopening crawls, scheduling, command line, price, account or licence key, source code. Then one honest paragraph: Screaming Frog's paid version does much that Yelling Toad does not yet (sitemaps, custom extraction, structured data, integrations and more). No speed claims, no "replacement" claim. Screaming Frog's side is checked against its own pricing page while building, the section carries a "checked on" date and a link to that page, and any row that cannot be confirmed is dropped.

**Copy rules** (from the product facts, so the site never overclaims): the app opens on Home; one crawl at a time, the queue runs them in order; schedules run while the app is open or in the tray; rendered mode is slower and does not scroll or click; no proxy, login, cookies or custom headers; no numbers for site size or speed; never "the only network traffic is the crawl" (there is an update check); CLI export flag is `--export`.

## Build

**Single source of truth (DRY).**
- `src/config/product.ts` takes name, tagline, author, and the repo, issues and source links from `shared/brand.ts` (pure, no imports). The site-only fields stay there.
- The Issue checks docs page and the Home "What it checks" section read `ISSUE_LIST` from `shared/crawl/issues.ts`; view and column labels come from `shared/crawl/views.ts` and `columns.ts`. Check first that these load under Astro and under Node (the tests import config with Node); if one drags in something that does not, copy the labels into `src/config/` with a comment naming the source instead.
- `src/config/deploy.ts`: `siteBase` becomes `/yelling-toad-website-scanner`. `package.json` name becomes `yelling-toad-website`. `.env.example` and `README.md` follow.
- `src/lib/installScript.ts` already builds from `product`; `debFileName` gives `yelling-toad_*_amd64.deb`, which matches `electron-builder.yml`.

**Components** (`src/components/`, each under about 300 lines, scoped styles, tokens only):
- New replicas in `src/components/app/`: `AppStartForm`, `AppIssuesPanel`, `AppWorkspace` (tabs, grid, detail strip), sharing one `appReplica.css` for the app's grid, tab, button and field rules. Example data in `src/config/exampleCrawl.ts`.
- New: `CompareTable`, `CheckGroups`, `DocsNav`.
- Kept: `Button`, `Card`, `CommandBlock`, `ContactForm`, `Header`, `Footer`, `PageHeading`, `SectionHeading`, `SignupSection`, `ThemeToggle`, `TitleBlock` (the app has the same footer title block; drop "Drawing" and "Revision" wording that belonged to the blueprint theme).
- Removed: `SheetIndex`, `WindowFrame`, `demos` and `screenshots` in `content.ts`, `public/images/*` (old screenshots, placeholder, capture README).

**Docs.** Move from one imported Markdown file to a content collection: `src/content.config.ts` (glob loader over `src/content/docs/*.md`, frontmatter `title`, `description`, `order`), `src/pages/docs/index.astro` and `src/pages/docs/[slug].astro`, sharing one `DocsLayout`. The Issue checks page is an `.astro` page generated from `ISSUE_LIST` (label, severity, help text, grouped), so it cannot drift from the app. The Command line page is written from `docs/guides/cli.md` in plain language and links to that file for the full reference. Astro 7 is recent: read its content-collection docs before writing this.

**Brand assets.** `public/favicon.svg` and `public/social.svg` redrawn from the app icon (olive square, cream crosshair ring, copper centre dot) with the name and tagline; `social.png` rendered from the SVG (Inkscape if present, else a Playwright screenshot).

**Tests** (`website/tests/`): keep the structure. Update `helpers.ts` (drop `demos`), replace the eight-demo table check in `design.spec.ts` with checks for the hero replica, the comparison table and the docs pages (each docs route: one `h1`, title, no overflow at 1440 and 390), and make the footer "N of 4" read `navigation.length`.

**Repo docs.** `website/README.md` rewritten; the root `CLAUDE.md` lines that call `website/` "still the template's" updated; `README.md` and `TODO.md` mentions likewise.

## How the work is split

Medium team, about seven subagents on Sonnet and Haiku, none on Fable. I do the foundation first so the others build on fixed tokens and config, then two waves:

| Wave | Model | Assignment | Owns |
|---|---|---|---|
| 0 | me | Design doc, tokens, `product.ts`/`deploy.ts`, shared-import check | `global.css`, `src/config/product.ts`, `deploy.ts`, `site.ts` |
| 1 | Sonnet | App replicas and example data | `src/components/app/*`, `exampleCrawl.ts` |
| 1 | Sonnet | Docs collection, layout, nav, Issue checks page | `content.config.ts`, `src/pages/docs/*`, `DocsNav`, `DocsLayout` |
| 1 | Sonnet | Docs copy: the five written pages | `src/content/docs/*.md` |
| 1 | Sonnet | Download, Contact, 404, forms copy, installer check | `download.astro`, `contact.astro`, `config/pages/{download,contact,notFound}.ts`, `forms.ts` |
| 1 | Sonnet | Favicon and social image | `public/favicon.svg`, `social.svg`, `social.png` |
| 1 | Haiku (web) | Confirm Screaming Frog's free-tier facts from its own site | none (reports back) |
| 2 | Sonnet | Home page, `CheckGroups`, `CompareTable`, header/footer/title block | `index.astro`, `config/pages/home.ts`, `content.ts`, those components |
| 2 | Sonnet | Tests | `website/tests/*` |
| 2 | Haiku | READMEs and `CLAUDE.md` | `website/README.md`, root docs |

I review every result, take screenshots, and fix what the look needs myself.

**Commits** on `feat/website`, tagged with the session name, about six to eight: design doc; tokens and brand config; app replicas; home page and comparison; download, contact and installer; docs; assets; tests and repo docs. Push and pull request only when you say so.

## Verification

1. `pnpm --dir website install`, then `pnpm --dir website check` and `pnpm --dir website build`, reading each exit status.
2. `pnpm --dir website test:browser` (both passes: forms configured and not).
3. Screenshots of every page with Playwright at 1440 and 390 wide, light and dark, read by me against the app's look: palette, type, the hero replica, no overflow, visible focus, no uppercase.
4. Contrast: text and accent pairs are the app's own, already checked by `pnpm theme:check toad`; recheck any pair the site adds.
5. `curl` the built `install.sh` and confirm it names `areimel/yelling-toad-website-scanner` and `yelling-toad`.
6. Grep the built `dist/` for "App Template", "electron-app-template", "demo", "Blueprint" and "sheet index": no hits.
7. Root `pnpm typecheck && pnpm test` once, since `CLAUDE.md` and possibly `shared/` imports are touched (no `shared/` file is edited).

Known limit after this work: the download links and the installer reach GitHub releases, so they work only once a release with the `.deb` and `SHA256SUMS` is published.
