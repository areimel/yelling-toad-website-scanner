# Contributing to Yelling Toad

Thank you for looking at Yelling Toad. It is a free, open-source (MIT) desktop SEO crawler, and it is in public beta. Bug reports, feature requests and pull requests are welcome.

- **Bugs and feature requests:** open an issue at https://github.com/areimel/yelling-toad-website-scanner/issues and use the form that fits.
- **Security problems:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Setup

Yelling Toad is built and tested on Linux. You need Node 24 and pnpm 11. The exact pnpm version is pinned in `package.json`, and `corepack enable` provides it.

```bash
corepack enable
pnpm install
pnpm dev          # Vite, the main-process build in watch mode, and Electron
```

The root `README.md` describes the app for people who use it, and [README-DEV.md](README-DEV.md) is the short technical introduction. [CLAUDE.md](CLAUDE.md) is the full guide to the code: its layout, how a crawl runs, the commands and the rules.

## Checks before a commit

Run these before every commit:

```bash
pnpm typecheck && pnpm test
```

Check the exit status of each one. Piping a check through `tail` or `grep` hides a failure.

Run the end-to-end suite when a change touches the app's behaviour:

```bash
pnpm test:e2e
```

It runs Playwright on the built app, crawls a local fixture site, and needs Xephyr or Xvfb installed. CI runs the same checks on pull requests.

## The website

`website/` is the project's public Astro site. It is a separate pnpm project with its own checks, which the root gates do not run:

```bash
pnpm --dir website check
pnpm --dir website build
pnpm --dir website test:browser
```

It imports `shared/brand.ts`, `shared/crawl/` and `shared/format.ts`, so a change to those can break the site's build. Run its checks after such a change. See `website/README.md`.

## Main rules

The full list is in the "Rules" section of [CLAUDE.md](CLAUDE.md). The main ones are:

- **Tokens only.** No raw hex or rgba colours outside `renderer/theme/`.
- **Common components first.** Reuse `renderer/components/common/` and the hooks. Every common component has a styleguide sheet.
- **Files under about 300 lines.** Split by responsibility.
- **Pure logic in tested modules.** Keep it in `*Model.ts`, `*Core.ts` or `*Shape.ts` files, with tests.
- **Layering.** `shared/` imports neither Electron nor React. `electron/` never imports from `renderer/`. `electron/engine/` and `cli/` never import Electron.
- **Crawled text is hostile.** Render it as React text only, never as HTML, and never build SQL or a regular expression from it.
- **Schema changes are append-only.** Add a new migration; never edit an existing one.

Style: two spaces, double quotes and semicolons. Follow the surrounding code. There is no lint or format script.

## Commits and pull requests

Use small commits, one workstream per commit. Each commit should pass `pnpm typecheck && pnpm test` on its own. The subject line is imperative and may start with an area, such as `Engine:`, `Crawler:`, `Jobs:`, `Settings:`, `Tests:` or `Docs:`. The body says what changed and why.

Open pull requests against the `staging` branch, not `main`. `main` takes changes only from `staging`, when a release is ready; a pull request from any other branch into `main` fails the `source-is-staging` check and cannot be merged.

Before you open a pull request, read [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md). If a change alters behaviour, update the docs that describe it.

## Reporting a bug

Open an issue with the bug report form. It asks for the app version, how you installed it, your system, the crawl mode and a log excerpt. Remove any private addresses from the log before you paste it.
