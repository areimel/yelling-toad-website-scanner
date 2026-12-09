import { Readout, ReadoutRow } from "../../../../components/common/Readout";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "readout",
  title: "Readout",
  family: "display",
  source: "renderer/components/common/Readout.tsx",
  exports: ["Readout", "ReadoutRow"],
  purpose: "A large mono numeral with a small label under it, for one headline count. ReadoutRow lines several up with hairlines between them and wraps on narrow widths.",
  useFor: [
    "A status plate of counts: Total, Done, Open, Failed and the like.",
    "One number that deserves to be read first, with the tone saying whether it is a problem (danger) or quiet (muted).",
  ],
  notFor: [
    "A count inside a chip or a filter: use Badge with count.",
    "A state in words: use StatusDot.",
    "Counts that compare with each other: use BarList.",
  ],
  snippet: "<ReadoutRow ariaLabel=\"Tasks\">\n  <Readout value={24} label=\"Total\" />\n  <Readout value={2} label=\"Failed\" tone=\"danger\" />\n</ReadoutRow>",
  specimens: [
    { label: "Medium", render: () => <Readout value={24} label="Total" /> },
    { label: "Large", render: () => <Readout value={24} label="Total" size="lg" /> },
    {
      label: "Tones",
      render: () => (
        <div className="styleguide-row">
          <Readout value={17} label="Active" tone="accent" />
          <Readout value={5} label="Paused" tone="muted" />
          <Readout value={2} label="Missing" tone="danger" />
          <Readout value={9} label="Synced" tone="success" />
        </div>
      ),
    },
    {
      label: "A status plate row", wide: true,
      render: () => (
        <ReadoutRow ariaLabel="Task totals">
          <Readout value={24} label="Total" />
          <Readout value={17} label="Active" tone="accent" />
          <Readout value={5} label="Paused" tone="muted" />
          <Readout value={3} label="Uncommitted" />
          <Readout value={2} label="Missing" tone="danger" />
          <Readout value="04" label="Due" />
        </ReadoutRow>
      ),
    },
  ],
  notes: [
    "Value comes first in the markup so assistive technology reads \"24 Total\".",
    "The numeral is tabular mono; the tone sets its colour through --tone-text.",
    "Styles are in renderer/styles/instruments.css (readout, readout-row).",
  ],
} satisfies CatalogueEntry;
