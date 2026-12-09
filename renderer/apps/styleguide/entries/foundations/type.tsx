import { FONT_SIZES } from "../../../../theme/tokenList";
import { TokenName, TokenRows } from "../../FoundationParts";
import type { CatalogueEntry } from "../../types";

const SAMPLE = "Notes, tasks and a timer";
const SIZE_USE: Record<string, string> = {
  "fs-xs": "Labels, badges", "fs-sm": "Secondary text", "fs-md": "Body text", "fs-lg": "Lead text, h4", "fs-xl": "h3",
  "fs-2xl": "h2", "fs-3xl": "h1", "fs-display": "The Timer clock only",
};

export const entry = {
  id: "type",
  title: "Type",
  family: "foundations",
  source: "renderer/styles/base.css",
  exports: ["renderer/theme/tokens.css"],
  purpose: "Barlow for text, Barlow Condensed for headings and display lines, and a mono face for labels and small print. Fonts are bundled, never loaded from a CDN.",
  useFor: ["Headings by element: h1 to h4 already carry the right size, weight and tracking.", "Sizes by token, never a raw pixel value."],
  notFor: ["A new font size when a token fits.", "Bold body text: use the regular or medium weight."],
  snippet: ".notes-title { font-family: var(--font-display); font-size: var(--fs-2xl); font-weight: var(--fw-bold); }",
  specimens: [
    {
      label: "Headings", wide: true,
      render: () => (
        <div className="styleguide-stack">
          <h1>Heading one</h1>
          <h2>Heading two</h2>
          <h3>Heading three</h3>
          <h4>Heading four</h4>
        </div>
      ),
    },
    {
      label: "Body",
      render: () => (
        <div className="styleguide-stack">
          <p>Body text sits at the body line height, which keeps paragraphs open and easy to scan.</p>
          <p className="styleguide-muted">Muted text carries secondary facts and keeps its contrast on every surface.</p>
          <p className="styleguide-small">Small text is used for hints and table cells.</p>
        </div>
      ),
    },
    {
      label: "Faces",
      render: () => (
        <div className="styleguide-stack">
          <TokenRows names={["font-text", "font-display", "font-mono"]} draw={(n) => <span style={{ fontFamily: `var(--${n})` }}>Hamburgefonstiv 0123</span>} />
          <p className="styleguide-muted">The display face (Barlow Condensed) sets headings and the sheet titles; the text face sets everything else.</p>
        </div>
      ),
    },
    {
      label: "Size scale", wide: true,
      render: () => (
        <div className="styleguide-token-rows">
          {FONT_SIZES.map((n) => (
            <div key={n} className="styleguide-type-row">
              <TokenName name={n} />
              <span className="styleguide-type-use">{SIZE_USE[n]}</span>
              <span className="styleguide-type-sample" style={{ fontSize: `var(--${n})` }}>{SAMPLE}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      label: "Weights",
      render: () => (
        <TokenRows
          names={["fw-regular", "fw-medium", "fw-bold"]}
          draw={(n) => <span style={{ fontWeight: `var(--${n})`, fontSize: "var(--fs-lg)" }}>Weight sample</span>}
        />
      ),
    },
    {
      label: "Line height",
      render: () => (
        <TokenRows
          names={["lh-tight", "lh-body"]}
          draw={(n) => <span className="styleguide-lines" style={{ lineHeight: `var(--${n})` }}>Two short lines of text<br />set at this height</span>}
        />
      ),
    },
  ],
} satisfies CatalogueEntry;
