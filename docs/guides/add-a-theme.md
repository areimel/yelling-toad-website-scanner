# Add a theme

> Inherited from the app template. It still applies to Yelling Toad as written; deep links use the `yelling-toad://` scheme.

The runbook for a new app theme. Follow it in order: pick a palette, write the CSS, run `pnpm theme:check <id>` until it is clean, then look at it. The contrast rules are in code (`renderer/theme/contrastRules.ts`), so most mistakes show up in the report before anyone opens the app.

Examples use the id `slate`. The six themes that exist are Toad (`renderer/theme/themes/toad.css`, the default), Blueprint (`blueprint.css`), Graphite (`graphite.css`), Kraft (`kraft.css`), Gruvbox (`gruvbox.css`) and Kojima (`kojima.css`); read the one closest to your palette before you start.

## What a theme is

- One CSS file in `renderer/theme/themes/` with four blocks: light soft, light hard, dark soft and dark hard (mode x contrast).
- Each block sets the same 13 base tokens (`BASE_TOKENS` in `renderer/theme/tokenList.ts`), each as a six-digit hex colour, and nothing else.
- Everything else colour-wise is derived in `renderer/theme/tokens.css` (`--hover`, `--selected`, `--scrim`, `--grid`, `--control-border`, `--focus`, `--media-bg`, `--media-ink`). Never set a derived token in a theme.
- The accent override in Settings replaces `--accent`, `--accent-ink` and `--accent-text` at runtime, on top of any theme.
- Type, spacing, shape and motion tokens are shared by all themes. A theme changes colour only.
- The settings keep one theme and one contrast per mode: `lightTheme` with `lightContrast`, `darkTheme` with `darkContrast`. An unknown theme id heals to the default. `useTheme` sets `data-theme`, `data-mode` and `data-contrast` on `<html>`.
- Once the theme is in `THEMES` (`shared/theme.ts`) it shows by itself in Settings > Appearance (the theme picker of each mode) and in `themeVariants()` (the tests and `pnpm theme:check`). There is no picker code to write.

## Quick start

| File | What |
| --- | --- |
| `renderer/theme/themes/slate.css` | the four colour blocks |
| `renderer/theme/index.css` | `@import "./themes/slate.css";` |
| `shared/theme.ts` | an entry in `THEMES` and one in `WINDOW_BG` |
| `THIRD_PARTY_NOTICES.md` | a `## <name> colour palette` section, when the palette has a licence |

1. Pick the source palette and note its licence ([Pick a source palette](#pick-a-source-palette)).
2. Copy `renderer/theme/themes/kraft.css` to `slate.css`. Change `kraft` to `slate` in every selector and rewrite the header comment.
3. Keep the selector form exactly, because `parseThemeBlock` and the tests read it with a regular expression: `:root[data-theme="slate"][data-mode="light"][data-contrast="soft"],` then a newline and `[data-theme="slate"][data-mode="light"][data-contrast="soft"] {`, with the declarations inside and a closing `}` on its own. Repeat for `light` `hard`, `dark` `soft` and `dark` `hard`. A block must hold only `--name: #rrggbb;` lines (no nested braces).
4. Fill the 13 tokens in each block ([Colour roles](#colour-roles), [Soft and hard](#soft-and-hard)).
5. Add `@import "./themes/slate.css";` to `renderer/theme/index.css`.
6. In `shared/theme.ts` add `{ id: "slate", name: "Slate" }` to `THEMES`, and `slate: { light: { soft: "<--bg>", hard: "<--bg>" }, dark: { soft: "<--bg>", hard: "<--bg>" } }` to `WINDOW_BG`. Main sets the window colour from this before the page paints, so each value must equal that block's `--bg`.
7. Add the notice to `THIRD_PARTY_NOTICES.md` if the palette has a licence.
8. Run `pnpm theme:check slate` and fix until it ends with `0 failed` ([Tuning loop](#tuning-loop)).
9. Run `pnpm typecheck && pnpm test`. Check the exit status itself.
10. Look at it ([Look at it](#look-at-it)), then commit ([Checklist](#checklist)).

## Pick a source palette

A palette that already has light and dark forms and a hard/soft idea saves the most work. One you have to invent from is fine; the rules below do not care where the colours come from.

1. Licence. Note it before you copy any colour. MIT and similar licences need the notice text kept: add a section to `THIRD_PARTY_NOTICES.md` with the source URL, the licence and copyright line, then the licence text. Settings > About lists the `##` headings.
2. Name and id. The name is for people ("Slate"); the id is lower case, letters only, and is the file name, the selector value and the `THEMES` key.
3. Before writing CSS, write down from the source palette:
   - its background ramp, darkest to lightest, for both modes (typically five or six steps);
   - its foreground ramp (the text colours, strongest to quietest);
   - its accent, its red and its green, each in the bright form and the darker form. Dark themes use the bright forms; light themes use the dark ones.

## Colour roles

| Token | What the app uses it for | How to pick it |
| --- | --- | --- |
| `--bg` | the page behind everything; the window colour (`WINDOW_BG`) | Dark: the darkest background step. Light: the page paper, a step off the surface. |
| `--surface` | cards, panels, fields | Dark: one step lighter than `--bg`. Light: a step brighter than `--bg` in all three shipped themes. |
| `--surface-raised` | dialogs, menus, hovered or inset blocks | The surface furthest from `--text`: lightest on dark, brightest on light. |
| `--text` | body text | The strongest foreground step. 4.5:1 on all three backgrounds. |
| `--text-muted` | secondary text and control borders (`--control-border` is this token) | A quieter foreground step. 4.5:1 on all three backgrounds, because a border must also reach 3:1 and text must reach 4.5. |
| `--line` | decorative rules and the home drafting grid only | A step between the surfaces and the muted text. Not checked; never use it for a control border. |
| `--accent` | accent fills: primary button, bars | The palette's accent. |
| `--accent-ink` | text on an accent fill | Whichever of the darkest or lightest palette colours reaches 4.5:1 on `--accent`. |
| `--accent-text` | the accent used as text, the focus ring and the selection bar | Equal to `--accent` when that passes; otherwise a darker (light) or lighter (dark) step. |
| `--danger` | danger fills: the danger button | A bold red. Needs 3:1 on `--bg` and `--surface`. |
| `--danger-ink` | text on a danger fill | A light or dark palette extreme, whichever reaches 4.5:1 on `--danger`. |
| `--danger-text` | danger text, field errors, thin lines | Readable red on all three backgrounds (4.5:1). On dark themes a lighter coral than the fill. |
| `--success` | success text and marks | A green that reaches 4.5:1 on `--surface` and `--surface-raised`. |

Fill and text come as pairs. The fill (`--accent`, `--danger`) paints a button and has `--accent-ink` or `--danger-ink` on top. The text colour (`--accent-text`, `--danger-text`) is the same hue chosen to read as text on the surfaces. They may be one value or two. In CSS, use `--danger` only for fills and `--danger-text` for any text, border or icon.

## Soft and hard

Soft and hard are two readings of one theme. Hard is the bolder one: the darkest dark and the brightest light, the strongest text. Soft is easier on the eyes: the page and the text are pulled toward each other. Both must pass every rule; soft text on `--bg` must still be lower in contrast than hard.

Recipe:

1. Write the hard blocks first, from the palette's hard-contrast backgrounds and strongest foreground.
2. Make the soft blocks by moving `--bg` toward the palette's softer background and `--text` one step quieter. Leave the accent, danger, success and ink tokens alone unless the report says otherwise.
3. Change the surfaces as little as you can. Coloured text is checked on `--surface-raised`, so dimming surfaces costs contrast for every coloured token.

Shipped examples (text on `--bg`):

| Theme and mode | Hard `--bg` / `--text` | Ratio | Soft `--bg` / `--text` | Ratio |
| --- | --- | --- | --- | --- |
| Blueprint light | `#eef2f6` / `#14315c` | 11.5 | `#e6ebf1` / `#29446c` | 8.2 |
| Blueprint dark | `#0f2a52` / `#e6eefa` | 12.2 | `#16294a` / `#cfdbee` | 10.4 |
| Graphite light | `#f1f2f4` / `#1e2329` | 14.1 | `#e8e9ec` / `#323840` | 9.7 |
| Graphite dark | `#23272c` / `#e8eaed` | 12.5 | `#272b30` / `#d2d6db` | 9.8 |
| Kraft light | `#efe6d6` / `#3a2a1a` | 11.1 | `#e6dcca` / `#4d3d2b` | 7.7 |
| Kraft dark | `#2b2219` / `#f2e8d9` | 12.9 | `#2e261e` / `#dcd0bd` | 9.8 |

## Contrast rules

`renderer/theme/contrastRules.ts` is the source of truth: `CONTRAST_RULES` is one list of 18 pairs. `tests/theme.test.ts` (run by `pnpm test`) and `pnpm theme:check` both read that list, so they cannot disagree. If this table and the file differ, the file wins.

| Pair (text on background) | Minimum | Where it shows up |
| --- | --- | --- |
| `text` on `bg`, `surface`, `surface-raised` | 4.5 | body text |
| `text-muted` on `bg`, `surface`, `surface-raised` | 4.5 | muted text; control borders (`--control-border`) |
| `accent-ink` on `accent` | 4.5 | text on the accent button |
| `danger-ink` on `danger` | 4.5 | text on the danger button |
| `accent-text` on `surface`, `surface-raised` | 4.5 | accent text; focus ring and selection bar on surfaces |
| `accent-text` on `bg` | 3 | focus ring and selection bar |
| `danger-text` on `bg`, `surface`, `surface-raised` | 4.5 | danger text, field errors |
| `success` on `surface`, `surface-raised` | 4.5 | success text |
| `danger` on `surface`, `bg` | 3 | danger button |

The test and `theme:check` also check, outside that list:

- the block exists and has exactly the 13 base tokens, no more and no fewer;
- `WINDOW_BG[theme][mode][contrast]` equals that block's `--bg` (case is ignored);
- per mode, soft `--text` on `--bg` has lower contrast than hard (`softBelowHard`).

`pnpm theme:check [id]` prints every pair with its ratio, ends each theme with `<id>: N checks, M failed` and exits 1 if any failed. With no argument it checks every theme; an unknown id prints the known ones and exits 1. A new theme is checked only after it is in `THEMES` and has a file, so do step 6 of the quick start before the first run.

## Tuning loop

1. Run `pnpm theme:check slate`.
2. Read the lines marked `FAIL`. The columns are the pair, the measured ratio, the minimum and the verdict.
3. `try <hex>` is the foreground moved toward black or white (whichever is further from the background) until the pair passes. It is the nearest passing colour in that direction, not a good colour. Prefer a nearby step from the source palette that passes; use the suggestion when none does.
4. Before darkening or lightening a foreground, check whether a background is the problem. If several coloured tokens fail on the same background, move that background.
5. Fix, then re-run until `0 failed`.

## Known pitfalls

From building the soft variants of the shipped themes.

| Where | Problem | Fix |
| --- | --- | --- |
| Dark danger fill | A dull red such as `#e5484d` is under 3:1 on a saturated navy `--bg`, and its dark ink is under 4.5:1. | Use a brighter fill (Blueprint dark `#ff6259`, Kraft dark `#f85a52`) with the palette's dark ink; keep the readable coral in `--danger-text`. |
| Light muted text | Dimming `--bg` for soft pushes `--text-muted` under 4.5:1 (Blueprint light soft). | Darken `--text-muted` a step, or keep the hard value. |
| Soft surfaces | Dimming all three backgrounds costs contrast for every coloured token. | Soft comes from `--bg` and `--text`; move the surfaces only a little. |
| Soft below hard | Soft `--text` as strong as hard. | One step quieter. `softBelowHard` fails otherwise. |

## Look at it

The report proves the numbers. It does not show whether the theme looks right.

1. `pnpm dev`, open Settings > Appearance, set the mode and pick the new theme and the style (soft or hard) for light and dark. Cycle the mode with Ctrl/Cmd+Shift+L.
2. A capture, for a check without a person at the keyboard (see CLAUDE.md, "Verifying without a person"). Seed `settings.json` in a throwaway profile, then capture the Settings sheet or a demo:

```bash
pnpm exec vite build --configLoader runner && pnpm build:electron
S=$(mktemp -d)
echo '{"version":1,"values":{"mode":"light","lightTheme":"slate","lightContrast":"soft","darkTheme":"slate","darkContrast":"hard"}}' > $S/settings.json
APP_CAPTURE=$S/out.png APP_CAPTURE_SIZE=1280x800 APP_CAPTURE_DELAY=4000 \
  pnpm exec electron --no-sandbox --user-data-dir=$S . yelling-toad://settings
```

Change `mode` and the contrast values and capture again for the other variants. Use a nested display (Xephyr) when you do not want a window on your desktop.

What to check by eye, in all four variants: danger and accent text (an overdue task, a field error), a dialog, field borders and the focus ring, and the theme chips in Settings.

## Checklist

- [ ] `pnpm theme:check <id>` ends with `0 failed`
- [ ] `pnpm typecheck && pnpm test` exit 0
- [ ] the theme appears in the theme picker of both modes in Settings > Appearance
- [ ] all four variants apply (a capture of each), and system mode picks the right one
- [ ] no flash of the wrong colour when the window opens (`WINDOW_BG` equals `--bg`)
- [ ] the licence notice is in `THIRD_PARTY_NOTICES.md`, if the palette has one

One commit, with the subject `Theme: add <Name> (soft and hard, light and dark)` and a body saying where the palette comes from and what you changed from its stock values and why.

The website has its own tokens in `website/src/styles/global.css`; a new app theme does not change it.
