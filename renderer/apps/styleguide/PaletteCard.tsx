import { BASE_TOKENS } from "../../theme/tokenList";
import { contrastRatio, isHex } from "../../theme/color";
import type { Contrast, ResolvedMode, ThemeId } from "../../../shared/theme";
import { useTokenValues } from "./FoundationParts";
import "./palettes.css";

export interface PaletteVariant { theme: ThemeId; themeName: string; mode: ResolvedMode; contrast: Contrast }

const NAMES = [...BASE_TOKENS];

/** One theme variant as a paint chip: it sets its own data attributes, so it shows that variant in any frame. */
export function PaletteCard({ variant }: { variant: PaletteVariant }) {
  const [ref, v] = useTokenValues(NAMES);
  const ratio = isHex(v.text) && isHex(v.bg) ? contrastRatio(v.text, v.bg) : null;
  const name = `${variant.mode === "dark" ? "Dark" : "Light"} ${variant.contrast}`;
  return (
    <article
      className="styleguide-palette"
      ref={ref}
      data-theme={variant.theme}
      data-mode={variant.mode}
      data-contrast={variant.contrast}
      aria-label={`${variant.themeName} ${name}`}
    >
      <header className="styleguide-palette-head">
        <div>
          <p className="styleguide-palette-theme label">{variant.themeName}</p>
          <p className="styleguide-palette-variant label">{name}</p>
        </div>
        <p className="styleguide-palette-ratio" title="Contrast of text on bg">
          {ratio === null ? "" : `${ratio.toFixed(1)}:1`}
          <span className="label">Text on bg</span>
        </p>
      </header>

      <div className="styleguide-palette-scene">
        <div className="styleguide-palette-panel">
          <div className="styleguide-palette-cell">
            <span className="styleguide-palette-aa" aria-hidden="true">Aa</span>
            <div className="styleguide-palette-copy">
              <p className="styleguide-palette-body">Body text on a raised cell.</p>
              <p className="styleguide-palette-muted">Muted secondary line.</p>
              <span className="styleguide-palette-bar" />
            </div>
          </div>
          <div className="styleguide-palette-row">
            <span className="styleguide-palette-chip label">Remove</span>
            <span className="styleguide-palette-dot" />
            <span className="styleguide-palette-link">Open sheet</span>
          </div>
        </div>
      </div>

      <ul className="styleguide-palette-swatches">
        {NAMES.map((n) => (
          <li key={n} className="styleguide-palette-swatch">
            <span className="styleguide-palette-colour" style={{ background: `var(--${n})` }} />
            <span className="styleguide-palette-token">{n}</span>
            <span className="styleguide-palette-hex">{v[n] ?? ""}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
