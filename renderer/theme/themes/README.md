# Themes

One CSS file per theme. Each file has four blocks (light and dark, soft and hard) of the 13 base colour tokens; derived colours live in `../tokens.css`.

- `toad.css`: olive and moss-brown grounds, belly-cream text and the copper-amber of a toad's eye; light is reed and lichen paper. The app's own look.
- `blueprint.css`: drafting-sheet blue with white-blue ink.
- `graphite.css`: neutral cool greys, a quiet technical look.
- `kraft.css`: warm paper and dark brown ink, rust accent.
- `gruvbox.css`: the retro Gruvbox palette, warm and earthy.
- `kojima.css`: warm charcoal and ivory with safety orange as the only accent.

To add one, follow the runbook: [docs/guides/add-a-theme.md](../../../docs/guides/add-a-theme.md).

Check a theme's contrast with `pnpm theme:check [id]` (the rules are in `../contrastRules.ts`).
