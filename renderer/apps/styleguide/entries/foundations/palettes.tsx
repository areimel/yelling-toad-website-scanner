import { themeVariants } from "../../../../../shared/theme";
import { PaletteCard } from "../../PaletteCard";
import type { CatalogueEntry } from "../../types";

function Palettes() {
  const variants = themeVariants();
  const themes = [...new Set(variants.map((v) => v.theme))];
  return (
    <>
      {themes.map((t) => {
        const of = variants.filter((v) => v.theme === t);
        return (
          <section key={t} className="styleguide-palette-group">
            <h3 className="styleguide-palette-group-title label">{of[0].themeName}</h3>
            <div className="styleguide-palette-grid">
              {of.map((v) => <PaletteCard key={v.label} variant={v} />)}
            </div>
          </section>
        );
      })}
    </>
  );
}

export const entry = {
  id: "palettes",
  title: "Palettes",
  family: "foundations",
  source: "renderer/apps/styleguide/PaletteCard.tsx",
  exports: ["renderer/theme/themes/*.css", "shared/theme.ts"],
  purpose: "Every theme variant (light and dark, soft and hard) side by side, each drawn from its own tokens, so a palette can be judged without switching the app's theme.",
  useFor: ["Comparing the soft and hard variants of a mode.", "Checking a new theme's four variants at a glance."],
  notFor: ["Choosing a variant in the app (Settings > Appearance does that).", "Reading the frame's own colours (see Colour)."],
  snippet: '<section data-theme="kraft" data-mode="dark" data-contrast="hard">…</section>',
  specimens: [
    { label: "All variants", wide: true, single: true, render: () => <Palettes /> },
  ],
  notes: ["The cards ignore the Dark/Light switch: each one sets its own variant."],
} satisfies CatalogueEntry;
