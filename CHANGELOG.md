# Changelog

## Unreleased
- `pnpm dev` uses the next free port when 5173 is taken, so several projects can run at once
- Saved data can live in one SQLite database instead of JSON files; the switch is one constant in the store config, and existing JSON data is imported on the first launch. JSON stays the default
- Five themes: Gruvbox and Kojima are new. Each theme has a soft and a hard contrast, and its own choice for light and for dark
- Header Appearance menu, and Settings > Appearance rebuilt around the per-mode themes
- Styleguide: a dev-only catalogue of every token and common component, in light and dark; left out of release builds
- New common components: Popover, FormDialog, Card, Badge, TagInput, Readout, BarList and Ledger, among others
- Fixes: the page no longer flashes the wrong theme before the saved settings load; a data import that fails part way is undone; bookkeeping updates keep the record's updated time
- Testing: an end-to-end suite on the built app (`pnpm test:e2e`) and a screenshot command (`scripts/capture.mjs`) that runs in a nested display

## 0.1.0 - 2026-11-17
- First release of the template: a home menu (sheet index) linking to eight demo apps: Notes, Tasks, Editor, Clipboard, Timer, System info, News and Player
- Settings with three themes (Blueprint, Graphite, Kraft), light, dark or system mode, and an accent colour override
- Saved data in JSON files, with export, import and reset in Settings
- Native menu, command palette and shortcut help generated from one command table
- Tray icon, notifications, close to tray, deep links and a single-instance lock
- Typed IPC between the page and the main process, with every argument checked
