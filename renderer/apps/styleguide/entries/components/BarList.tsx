import { BarList } from "../../../../components/common/BarList";
import type { CatalogueEntry } from "../../types";

const STACKS = [
  { id: "astro", label: "Astro", count: 9 },
  { id: "react", label: "React", count: 7 },
  { id: "wordpress", label: "WordPress", count: 4 },
  { id: "electron", label: "Electron", count: 2 },
  { id: "", label: "No stack", count: 1 },
];

export const entry = {
  id: "bar-list",
  title: "BarList",
  family: "display",
  source: "renderer/components/common/BarList.tsx",
  exports: ["BarList", "BarListItem"],
  purpose: "Horizontal labelled bars: a label, a thin track filled to count over max, and the mono count. With onSelect a row is a button.",
  useFor: [
    "A breakdown of counts, such as items by format or by category.",
    "A bar that filters: clicking a row sends its id to the screen.",
  ],
  notFor: [
    "A series over time: use BarStrip.",
    "One headline number: use Readout.",
  ],
  snippet: "<BarList ariaLabel=\"Notes by format\" items={items}\n  onSelect={(id) => filterByFormat(id)} />",
  specimens: [
    { label: "Static", width: 360, render: () => <BarList ariaLabel="Notes by format" items={STACKS} /> },
    { label: "Selectable, an empty id is not", width: 360, render: () => <BarList ariaLabel="Filter by format" items={STACKS} onSelect={() => {}} /> },
    { label: "Quiet, fixed max", width: 360, render: () => <BarList ariaLabel="Open issues" tone="quiet" max={20} items={STACKS.slice(0, 3)} /> },
    { label: "Danger, fixed max", width: 360, render: () => <BarList ariaLabel="Broken links" tone="danger" max={20} items={STACKS.slice(0, 3)} /> },
  ],
  notes: [
    "The fill is a --bar variable (0 to 1) on each item, never a colour.",
    "The default max is the largest count; pass max to share one scale across lists.",
    "Styles are in renderer/styles/instruments.css (bar-list).",
  ],
} satisfies CatalogueEntry;
