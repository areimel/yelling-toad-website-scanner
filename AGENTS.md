# Repository guidelines

`CLAUDE.md` is the full guide: layout, how a crawl works, the rules, the security model and the gates. Read it first; this file only lists the basics and does not repeat it.

## Setup and checks

Node 24 (CI uses 24; there is no `engines` field or `.nvmrc`) and the pnpm version pinned in `package.json`. `pnpm install`, then `pnpm dev`.

Before every commit: `pnpm typecheck && pnpm test`, and check the exit status itself (do not pipe it through `tail` or `grep`). Target one test file with `pnpm test tests/engine/engine.test.ts`. `pnpm build` runs the type check and the three bundles (renderer, main and preload, crawl worker). `pnpm test:e2e` runs the Playwright suite on the built app; it crawls a local fixture site and needs a display (Xephyr or Xvfb, see `CLAUDE.md`, "Verifying without a person"). The `website/` folder is still the template's site and has its own checks (`pnpm --dir website check`, `build`, `test:browser`).

## Where things go

- Main process code in `electron/`; the crawl engine in `electron/engine/` (a worker thread, never imports `electron`; the build fails if it does); the page in `renderer/`; code both sides import in `shared/`. Main never imports from `renderer/`; `shared/` never imports `electron` or React.
- Crawl contracts live in `shared/crawl/`: views, columns, issues, labels, the worker protocol and the crawl settings. Add a check, a column or a view there first; the compiler then points at every other file to touch (`CLAUDE.md`, "Adding a crawl check, column or view").
- A sheet is `renderer/apps/<id>/` plus one line in `BASE_APPS` in `renderer/apps/registry.ts`. Guides for the template's common changes are in `docs/guides/`.
- Brand, IPC channels, commands, collections and colour tokens are each declared in one place; edit that place instead of copying values.
- New IPC channels: declare in `shared/ipc/`, handle and validate every argument in `electron/ipc/`. No channel takes a path or a URL from the page, except `crawl:start`.
- Pure logic goes in a tested module under `tests/`; keep files under about 300 lines; reuse `renderer/components/common/*` (each has a sheet in the styleguide) and extract a shared piece at the third use.

## Style

Two-space indentation, double quotes, semicolons; PascalCase components, camelCase functions, `use*` hooks. Copy is sentence case. Colours come from the tokens in `renderer/theme/`. No lint or format script is configured. Name tests `tests/**/*.test.ts` (vitest `describe`, `it`, `expect`); they do not start Electron or render the DOM. The Playwright specs live in `e2e/`.

## Commits and pull requests

Concise imperative subjects, optionally prefixed with the area (`Engine:`, `Crawl:`, `Crawler:`, `Crawls:`, `Main:`, `Store:`, `Shell:`, `Settings:`, `Docs:`); one workstream per commit, each passing the gates. Branch from `staging` and open pull requests against it (`gh pr create --base staging`; `staging` is the default branch, but name the base anyway); `main` takes only a pull request from `staging`, and direct pushes to it are refused. The full steps are in `CLAUDE.md`, "Branches, pull requests and pushing". A pull request says the problem, the behaviour now and how it was checked, and includes screenshots for visual changes. The capture harness in `CLAUDE.md` ("Verifying without a person", `scripts/capture.mjs`) makes them, including a crawl of the fixture site.
