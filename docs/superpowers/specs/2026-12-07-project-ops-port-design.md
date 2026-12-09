# Design: port Project Ops improvements into the template (2026-12-07)

## Context
Project Ops (`/home/alec/code_projects/desktop-app-projects/project-ops`, 144 commits) was cloned from this template. Since then it has built generic improvements that the template should get back, so the next project starts with them.

Decisions the user made:
- **Data source:** a JSON | SQLite choice. Postgres is out of scope for building now and gets a written guide only. Reason: the store is synchronous and Node has no synchronous Postgres client.
- **Themes:** port the whole variant system. That means soft/hard contrast, a theme per light/dark mode, the `--danger-text` split, a contrast checker and a header appearance menu. Keep Blueprint/Graphite/Kraft (adding soft blocks) and add Gruvbox and Kojima, for 5 themes.
- **Extras:** the styleguide screen with the release build flag, the new common components, the Playwright e2e suite and the capture CLI.
- **Test display:** Xephyr locally, with Xvfb as a fallback (and in CI).
- **Always:** the 3 template bugs Project Ops fixed:
  - the theme flashes before settings load (`ec7dd36`);
  - an import that fails part-way has no rollback (`9949794`);
  - `update` always bumps `updatedAt` (`91ada3a`).

Calls made during design (approved with the plan):
- **Default backend stays JSON** (`electron/store/config.ts`: `STORE_BACKEND = "json"`). Today's behaviour and docs stay valid, and a new project flips one constant. When the switch is set to `sqlite`, the first launch imports the existing JSON files (the Project Ops legacy importer, made generic).
- **SQLite uses real tables.** Notes, tasks and snippets each get a `TableDef` through Project Ops' table engine, not a JSON-blob table, because the point is to learn SQL. Window state, recents, news-cache and logs stay files, as in Project Ops.
- **Work happens on branch `feat/port-project-ops`**, not `main`. Each workstream builds in its own worktree and is merged into that branch as small commits.

## Team (subagents) and order
TODO list tracked in the session. Each agent gets the Project Ops source paths below plus the template rules from CLAUDE.md. Each must pass `pnpm typecheck && pnpm test` (exit status checked) before committing.

**Wave 1 (parallel, one worktree each)**

| # | Agent | Workstream | Ports from (Project Ops) |
|---|---|---|---|
| A | Haiku | 3 bug fixes, with tests | `ec7dd36` (useSettingsLoaded + useTheme), `9949794` (dataTransfer rollback), `91ada3a` (`keepUpdatedAt` in collectionCore) |
| B | Sonnet | Store backend seam + SQLite | `electron/store/sql/*`, `db.ts`, `migrations/`, `mappers/`, `legacyImport*.ts`, `settings.ts`, `tests/store/*` |
| C1 | Sonnet | Theme model: variants, per-mode settings, danger split, token list, contrast rules, `pnpm theme:check`; soft blocks for the 3 themes | `d5be156` `4214ba8` `3f6f088` `bb46ceb` `cf6dab6`, `renderer/theme/*`, `shared/theme.ts`, `shared/settings.ts`, `scripts/theme-check.mjs`, `scripts/lib/themeCheckEntry.ts` |
| D1 | Sonnet | Display lib (Xephyr → Xvfb fallback), capture CLI, seed profile for the 8 demos, Playwright harness | `scripts/lib/display.mjs` `capture.mjs` `capture-seed.mjs` `lib/seed.mjs`, `e2e/app.ts` `scriptsLib.d.ts`, `playwright.config.ts` |
| E1 | Sonnet | Common components | `175b0bc` Popover + Switch disabled, `dc7a38d` Card/Badge/TagInput/KeyValue, `eee7848` Readout/BarList/BarStrip/Ledger/Checkbox, `d3a70f3`+`e612aef` FormDialog + saveStep, `963472e` `e01f1e0` `7f7dbc7` `37852f7` `28d7a91`, `e90782d` spinner, `cd139ff` SplitPane, `14acf0b` tone classes, `9bb2919` inline/defaultOpen overlays |

**Wave 2 (after wave 1 is merged)**

| # | Agent | Workstream |
|---|---|---|
| C2a | Haiku | Gruvbox + Kojima theme CSS (soft/hard × light/dark), THEMES/WINDOW_BG entries, THIRD_PARTY_NOTICES, passes `theme:check` |
| C2b | Sonnet | ThemeControls + model test, Settings > Appearance, header appearance menu (Popover, open on hover) (`d54088c` `fc54904` `5f7a131`) |
| E2 | Sonnet | Styleguide screen as a dev-only app (`__STYLEGUIDE__` flag, `BASE_APPS`/`DEV_APPS`), coverage test, `build:release` + `scripts/check-release.mjs`; `dist*` use `build:release` (`3e3a424` `3117138`… `f080934`) |
| D2 | Sonnet | e2e specs for the template: screens (home, each demo, settings, light mode, empty profile), persistence across relaunch (notes, tasks, settings), export/reset/import round trip, JSON→SQLite import (run with the backend forced via an env override that works in dev builds only). CI: a separate `e2e` job using Xvfb. |

**Wave 3**

| # | Agent | Workstream |
|---|---|---|
| F | Haiku | Docs: CLAUDE.md (data source, themes, capture/e2e, styleguide, commands); guides `choose-a-data-source.md` (JSON vs SQLite, how to switch, Postgres outline), `add-a-theme.md` runbook, testing/capture section, `remove-a-demo.md` / `add-an-app.md` touch-ups; CHANGELOG; TODO |
| R | Sonnet | Review of the whole branch diff (feature-dev:code-reviewer). I fix what it confirms. |

About 11 agents in total, so well under 25. Sonnet does the build work; Haiku does the bug fixes, the theme CSS ports and the docs.

## Store design (B)
- Keep `Collection<F>` + `CollectionIo` (`electron/store/collectionCore.ts`) as the seam.
- Add `electron/store/backend.ts` with a `StoreBackend` interface:
  - `ioFor(spec)`
  - `settings.{read, write, clear}`
  - `isNewer()`, `resetNewer()`, `close()`
- Two implementations: `backends/json.ts` (today's code, moved) and `backends/sqlite.ts` (`node:sqlite`, no native build).
- `collection.ts`, `settings.ts` and `dataTransfer.ts` depend only on `StoreBackend`. This fixes the leaks Project Ops had.
- "Newer" becomes an explicit signal rather than the `version + 1` hack.
- Collection specs in `shared/collections/` stay the source of truth. The SQLite `TableDef`s go in `electron/store/sql/tables/`, one per collection. `001_initial.ts` creates `meta`, `settings`, `notes`, `tasks` and `snippets`.
- Tests run the existing collection suite over both backends (`describe.each`), plus db open/recovery, table engine, diff writer and import tests.

## Commits (on `feat/port-project-ops`, each passes the gates)
1. `Docs: design for porting Project Ops improvements` (spec at `docs/superpowers/specs/2026-12-07-project-ops-port-design.md`)
2. `Fix: theme flash before settings load, import rollback, keepUpdatedAt` (A)
3. `Store: backend seam with JSON and SQLite backends` (B, may be 2–3 commits)
4. `Theme: soft/hard variants, theme per mode, contrast checker` (C1)
5. `Components: Popover, FormDialog, Card, Badge and friends` (E1)
6. `Scripts: nested-display capture and Playwright harness` (D1)
7. `Theme: Gruvbox and Kojima; appearance menu` (C2)
8. `Styleguide: dev-only catalogue and release check` (E2)
9. `Tests: e2e suite and CI job` (D2)
10. `Docs: data sources, themes, testing` (F), then review fixes

## Verification
- `pnpm typecheck && pnpm test` after every merge, checking the exit status.
- `pnpm theme:check` passes for all 5 themes × 4 variants.
- `pnpm test:e2e` runs in Xephyr locally (Xephyr is installed; Xvfb is not installed here, so the fallback is exercised only by the CI job and by forcing it with `APP_CAPTURE_XVFB=1` if Xvfb gets installed).
- Capture screenshots, via `node scripts/capture.mjs`, of:
  - home;
  - Settings > Appearance;
  - the appearance menu;
  - the styleguide;
  - each new theme in light and dark.

  I look at the PNGs.
- Run once with `STORE_BACKEND = "sqlite"`, using a seeded JSON profile: notes import, the `.json.migrated-*` backup exists, and edits survive a relaunch.
- `pnpm build:release` passes and `check-release` finds no styleguide in `dist-renderer`.
- Nothing is pushed or merged into `main` without asking.
