## What changed and why

<!-- Describe the change and the reason for it. Link any related issue. -->

## How it was checked

<!-- The commands you ran and what they showed. For example: pnpm typecheck && pnpm test; pnpm test:e2e; a manual check of the screen you changed. -->

## Checklist

- [ ] `pnpm typecheck && pnpm test` pass.
- [ ] If the behaviour changed, the docs that describe it are updated (README.md for users, README-DEV.md, CLAUDE.md, the guides in `docs/`, CHANGELOG.md).
- [ ] If the change touches `shared/brand.ts`, `shared/crawl/`, `shared/format.ts` or the website, `pnpm --dir website check` passes.
