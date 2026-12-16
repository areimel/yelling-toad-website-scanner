# Website

The public site for Yelling Toad: a static Astro site with a home page, a download page, a docs section and a contact page. It is a separate pnpm project. Its checks are not part of the root `pnpm typecheck` or `pnpm test`.

## Commands

Use Node 24 and pnpm 11.22.0. From the repository root:

```sh
pnpm --dir website install --frozen-lockfile
cp website/.env.example website/.env
pnpm --dir website dev --background
```

Open **http://localhost:4321/yelling-toad-website-scanner/**. Manage the background server with `pnpm --dir website dev status`, `dev logs` or `dev stop`. Restart it after changing `website/.env`.

```sh
pnpm --dir website check          # astro check
pnpm --dir website build          # static output in website/dist
pnpm --dir website preview
pnpm --dir website test:browser   # see Browser tests below
```

## What is where

Copy and facts live in `src/config/` (one file per concern) and `src/config/pages/` (one file per page). Pages and components read from there.

| File | Holds |
| --- | --- |
| `src/config/product.ts` | Name, description, repository and licence. Imports `shared/brand.ts` from the app, so the two cannot drift. |
| `src/config/site.ts` | URL helpers, the install command and the navigation. |
| `src/config/deploy.ts` | Default origin and base path. `SITE_URL` and `SITE_BASE` override them. |
| `src/config/content.ts` | Footer, page meta defaults and the browser theme colours. |
| `src/config/forms.ts` | Web3Forms endpoint, subjects, and every form label and message. |
| `src/config/exampleCrawl.ts` | The example crawl the app replicas show. |
| `src/config/pages/*.ts` | Page copy for home, download, docs, contact and the 404 page. |

Docs are Markdown files in `src/content/docs/`. Each has `title`, `description` and `order` frontmatter, and the order sets the nav and the previous and next links. The **Issue checks** page is generated, not written in Markdown; its entry is in `src/config/pages/docs.ts`.

Things read from the app, so they cannot drift:

- `product.ts` reads `shared/brand.ts`.
- The home page's check list (`CheckGroups.astro`) and the Issue checks page read `shared/crawl/issues.ts`.
- The app replicas in `src/components/app/` take their labels, columns, views and severities from `shared/crawl/`.

## The app replicas

The pictures of the app are HTML and CSS replicas, not screenshots. They are decorative, labelled as images, and show the example crawl in `src/config/exampleCrawl.ts` (a small business site, with counts that add up). If the app's layout changes, update the replica markup in `src/components/app/` by hand.

## Colours

Colours come from the app's Toad theme. The tokens are in `src/styles/global.css`, and each is a `light-dark(light, dark)` pair. The theme toggle sets `data-theme` and stores the choice in `localStorage` under `themeStorageKey` (`src/config/site.ts`). Nothing else is stored in the browser.

Do not add raw colours to pages or components. The one exception is `meta.themeColors` in `src/config/content.ts`, the browser chrome colour for each scheme. Keep it equal to `--bg` in `global.css`.

## Install script

`/install.sh` is served by `src/pages/install.sh.ts`, not stored in `public/`. The script is built by `src/lib/installScript.ts` from `installCommand` in `src/config/site.ts`. To change the release file name or repository, edit `src/config/product.ts`.

## Social image

`public/social.png` is rendered from `public/social.svg` at 1200×630. Load the SVG with its sibling `favicon.png` available and the Barlow and Barlow Condensed fonts from `@fontsource` loaded, then save a Playwright screenshot as the PNG. Repeat this after editing the SVG or regenerating the favicon.

## Web3Forms setup

The signup and contact forms submit through [Web3Forms](https://web3forms.com/). Create an access key for the inbox that should receive submissions. Set it as `PUBLIC_WEB3FORMS_ACCESS_KEY` in `website/.env` for local work, or in the build environment. Rebuild after changing it.

- The key is public by design. It is embedded in the built HTML. Never use a private API secret.
- No key is committed to this repository, and `website/.env` is gitignored.
- With no key, both forms are disabled and show a visible message. This path is tested.
- Signup requires explicit consent to release updates. A contact inquiry never subscribes the sender.
- Both kinds of submission go to the configured inbox under different subjects (`src/config/forms.ts`). Signup is email capture, not a mailing-list integration, so handle launch messages and removal requests yourself.
- Restrict allowed domains in Web3Forms if your account supports it.

Real delivery needs your key and inbox to check. Tests mock every submission.

## GitHub Pages

The workflow `.github/workflows/website-pages.yml`, named **Deploy website**, runs only when dispatched manually. Local development and pushes do not deploy anything.

1. In repository Settings, Pages, choose **GitHub Actions** as the source.
2. Add the Actions secret `PUBLIC_WEB3FORMS_ACCESS_KEY`. It is the public key for the inbox.
3. Optionally set the Actions variables `SITE_URL` and `SITE_BASE`. When they are empty, the workflow builds with the defaults in `src/config/deploy.ts`. Set them only when the destination differs from those defaults.
4. Run **Deploy website** from the Actions tab.

For a custom domain, set `SITE_URL` to its HTTPS origin and `SITE_BASE` to `/`, then configure the domain in Pages settings. `SITE_URL` is the origin only. Keep any project path in `SITE_BASE`.

The workflow installs with the lockfile, runs `astro check`, builds, and deploys `website/dist`.

## Browser tests

```sh
pnpm --dir website test:browser
```

This builds and tests two production variants with Playwright: one with a dummy Web3Forms key and mocked responses, then one without a key. It starts and stops its own preview server on port 4321, so stop any running website dev server first, or pick another port with `PREVIEW_PORT=4410 pnpm --dir website test:browser`. The final build is left without the dummy key. No test submission reaches Web3Forms.

The suite uses `/usr/bin/google-chrome` when it exists. Otherwise run `pnpm --dir website exec playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a Chrome or Chromium binary. The tests in `tests/` cover desktop and mobile layouts, links, the docs, the command copy button, the theme toggle, consent, submission states and the unavailable-forms path.

## Editing

- Shared components live in `src/components/` and the layout in `src/layouts/`. Reuse them rather than repeating their markup.
- Colours, type and spacing come from the tokens in `src/styles/global.css`. See Colours above.
- Copy and product facts go in `src/config/`, not in page files.
- The home page compares the app with Screaming Frog. Recheck those facts against Screaming Frog's own site whenever you edit them.
- Use sentence case. Do not transform text to upper case in CSS.
- Keep files under roughly 300 lines. Split by responsibility when they grow.
