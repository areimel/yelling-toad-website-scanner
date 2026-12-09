import { Tabs } from "../../../../components/common/Tabs";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";

const VIEWS = [
  { id: "internal", label: "Internal", count: 1284 },
  { id: "external", label: "External", count: 96 },
  { id: "response", label: "Response codes", count: 1380 },
  { id: "titles", label: "Page titles", count: 1201 },
];

const DETAIL = [
  { id: "details", label: "Details" },
  { id: "inlinks", label: "Inlinks", count: 12 },
  { id: "outlinks", label: "Outlinks", count: 48 },
  { id: "headers", label: "Headers" },
];

const MANY = Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, label: `Section ${i + 1}`, count: i * 7 }));

export const entry = {
  id: "tabs",
  title: "Tabs",
  family: "layout",
  source: "renderer/components/common/Tabs.tsx",
  exports: ["Tabs", "TabsProps"],
  purpose: "A strip of labelled tabs with a hairline under it and an accent bar under the selected one. It renders no panels: the caller shows the content for the selected id.",
  useFor: [
    "Switching between views of the same data, such as the crawl result views, with a count after each label.",
    "The tabs of a detail pane, in the tighter small size.",
  ],
  notFor: [
    "A short exclusive choice inside a form or toolbar: use Segmented.",
    "Moving between screens of the app: use the shell navigation.",
    "Content that should all be visible at once: use sections.",
  ],
  snippet: "<Tabs label=\"Views\" value={view} onChange={setView}\n  tabs={[{ id: \"internal\", label: \"Internal\", count: 12 }]}\n  panelId=\"view-panel\" />\n<div id=\"view-panel\" role=\"tabpanel\">...</div>",
  specimens: [
    {
      label: "With counts", wide: true,
      render: () => <Live initial={"internal"}>{(v, set) => <Tabs label="Views" tabs={VIEWS} value={v} onChange={set} />}</Live>,
    },
    {
      label: "Small, for a detail pane", wide: true,
      render: () => <Live initial={"details"}>{(v, set) => <Tabs label="Detail" size="sm" tabs={DETAIL} value={v} onChange={set} />}</Live>,
    },
    {
      label: "Overflowing strip", width: 320,
      render: () => <Live initial={"t9"}>{(v, set) => <Tabs label="Many sections" tabs={MANY} value={v} onChange={set} />}</Live>,
    },
  ],
  notes: [
    "Left and Right move to the previous or next tab and select it; Home and End go to the first and last. Tab leaves the strip.",
    "When the strip is wider than its space it scrolls sideways without a scrollbar and keeps the selected tab in view.",
    "Pass panelId to set aria-controls on the selected tab, and give the panel that id with role=\"tabpanel\".",
  ],
} satisfies CatalogueEntry;
