import { ColourSwatches, ContrastTable, type SwatchSpec } from "../../FoundationParts";
import type { CatalogueEntry } from "../../types";

const BASE: SwatchSpec[] = [
  { name: "bg", role: "Page background" },
  { name: "surface", role: "Cards and panels" },
  { name: "surface-raised", role: "Raised cells, selected controls" },
  { name: "text", role: "Body text and headings" },
  { name: "text-muted", role: "Secondary text, control borders" },
  { name: "line", role: "Decorative hairlines" },
  { name: "accent", role: "Fills, bars and status lights" },
  { name: "accent-text", role: "The accent used as text or a thin line" },
  { name: "accent-ink", role: "Text on an accent fill" },
  { name: "danger", role: "Destructive fills, bars and dots" },
  { name: "danger-text", role: "Danger as text or a thin line" },
  { name: "danger-ink", role: "Text on a danger fill" },
  { name: "success", role: "Done and healthy" },
];

const DERIVED: SwatchSpec[] = [
  { name: "hover", role: "Pointer over a control" },
  { name: "selected", role: "Selected row or option" },
  { name: "scrim", role: "Behind dialogs" },
  { name: "media-bg", role: "Behind the Player" },
  { name: "media-ink", role: "Text over the Player" },
  { name: "grid", role: "Drafting grid" },
  { name: "control-border", role: "Edges of controls" },
  { name: "focus", role: "Keyboard focus ring" },
];

export const entry = {
  id: "colour",
  title: "Colour",
  family: "foundations",
  source: "renderer/theme/tokens.css",
  exports: ["renderer/theme/themes/*.css", "renderer/theme/tokenList.ts", "renderer/theme/color.ts"],
  purpose: "Thirteen base colours per variant (mode and contrast), set by the theme file. Everything else is derived from them, so a new theme or an accent override changes the whole interface.",
  useFor: ["Any colour in a style rule, by token name.", "Checking that a new pairing is readable before using it."],
  notFor: ["Raw hex or rgba outside renderer/theme/.", "Telling states apart by colour alone."],
  snippet: ".notes-card { background: var(--surface); color: var(--text); border: var(--line-w) solid var(--line); }",
  specimens: [
    { label: "Base palette", wide: true, render: () => <ColourSwatches tokens={BASE} showHex /> },
    { label: "Derived colours", wide: true, render: () => <ColourSwatches tokens={DERIVED} showHex={false} /> },
    { label: "Contrast of the pairs the interface uses", wide: true, render: () => <ContrastTable /> },
  ],
  notes: ["Hex values are read from the frame they sit in, so Dark and Light show their own."],
} satisfies CatalogueEntry;
