import { BarStrip } from "../../../../components/common/BarStrip";
import type { CatalogueEntry } from "../../types";

const WEEKS = [3, 5, 0, 2, 8, 6, 0, 4, 7, 9, 5, 12].map((value, n) => ({ key: `w${n + 1}`, value, title: `Week ${n + 1}` }));

export const entry = {
  id: "bar-strip",
  title: "BarStrip",
  family: "display",
  source: "renderer/components/common/BarStrip.tsx",
  exports: ["BarStrip", "BarStripValue"],
  purpose: "Vertical micro-bars for a time series over a baseline rule, like a sparkline made of bars. A zero value keeps a 1 px tick.",
  useFor: [
    "Activity over the last weeks, such as commits per week, with the current week highlighted.",
  ],
  notFor: [
    "Comparing named things: use BarList.",
    "A single number: use Readout.",
  ],
  snippet: "<BarStrip ariaLabel=\"Commits per week\" values={weeks} highlightLast />",
  specimens: [
    { label: "Default, last highlighted", width: 300, render: () => <BarStrip ariaLabel="Commits per week, last 12 weeks" values={WEEKS} highlightLast /> },
    { label: "Taller, no highlight", width: 300, render: () => <BarStrip ariaLabel="Commits per week" height={80} values={WEEKS} /> },
    { label: "All zero", width: 300, render: () => <BarStrip ariaLabel="No commits" values={WEEKS.map((w) => ({ ...w, value: 0 }))} /> },
  ],
  notes: [
    "The picture is role=img with the aria-label; a visually hidden list holds the values for screen readers.",
    "Bar height is a --bar variable (0 to 1 of the largest value); the strip height is --strip-h.",
    "Styles are in renderer/styles/instruments.css (bar-strip).",
  ],
} satisfies CatalogueEntry;
