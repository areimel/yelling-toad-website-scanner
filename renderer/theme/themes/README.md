# Themes

One CSS file per theme (`blueprint.css`, `graphite.css`, `kraft.css`). Each file has four blocks (light and dark, soft and hard) of the 13 base colour tokens; derived colours live in `../tokens.css`.

To add one, follow the runbook: [docs/guides/add-a-theme.md](../../../docs/guides/add-a-theme.md).

Check a theme's contrast with `pnpm theme:check [id]` (the rules are in `../contrastRules.ts`).
