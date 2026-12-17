# Protected `main`, updated only from `staging`

Short design, 2026-12-17. Approved in conversation.

## Why

`main` took direct pushes and pull requests from any branch. The owner wants `main` changed only by a pull request
from `staging`, for two reasons:

1. **Batch work for releases.** Feature branches merge into `staging` over time; one staging -> main pull request is
   a release.
2. **Test before main.** Every push to `staging` builds a `.deb` to download and try before it reaches `main`.

## Goals, non-goals

- Goals: no direct pushes, force pushes or deletion on `main`; only `staging` can be merged into it, with CI green;
  a test package per staging push; no cost.
- Non-goals: local git hooks (they enforce nothing on GitHub), tag protection, a change to how releases are cut.
- Anti-goal: a docs-only pull request blocked forever by a required check that never runs.

## Constraints

- Public repo on a personal account: rulesets and GitHub-hosted Actions minutes are free.
- GitHub has no rule for "pull requests only from branch X", so a workflow check, made required, does it.
- The owner cannot approve their own pull request, so no approvals are required.
- Releases are never pre-releases (the update check and installer read `releases/latest`).

## Approaches

- **A, chosen.** Rulesets on `main` and `staging`, a required `source-is-staging` check, required CI, and the staging
  `.deb` as a run artifact.
- B. A plus a website preview from staging. Dropped: GitHub Pages allows one site per repo, so it would need an
  outside host and account for little gain over `pnpm --dir website build`.
- C. A plus a pre-release from staging. Dropped: clutters Releases and works against the no-pre-release rule.

## Decided

- Owner bypass on `main` only inside a pull request (`bypass_mode: pull_request`): never a direct push, but a staging
  pull request can be merged without waiting for checks; GitHub logs it.
- `main` accepts merge commits only, so `staging` and `main` share history and a release does not leave staging
  looking diverged.
- `staging` forbids deletion and force push; anything may merge into it.

## As built

- `.github/workflows/staging-gate.yml`: job `source-is-staging` on pull requests into `main` (opened, synchronize,
  reopened, edited); fails unless the head is this repository's `staging`. No path filter, no permissions.
- `.github/workflows/ci.yml`: also runs on pushes to `staging`; pull requests have no path filter, and a `changes`
  job diffs the merge commit against its base and skips `check` and `e2e` when only `docs/`, `website/` or `*.md`
  changed (a skipped job counts as passed).
- `.github/workflows/staging-build.yml`: on push to `staging` (and by hand), `pnpm dist --publish never`,
  `check-fuses.mjs`, upload `release/*.deb` as `yelling-toad-staging-<sha7>`, kept 14 days.
- `.github/workflows/website-pages.yml`: the build job runs only from `main`.
- `.github/rulesets/main.json`, `staging.json` and a README with the `gh api` commands.

## Left to the builder

Rollout order: merge this into `main` before the rules exist, create `staging` from it, then apply the rulesets.
