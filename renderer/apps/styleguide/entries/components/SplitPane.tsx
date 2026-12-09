import { SplitPane } from "../../../../components/common/SplitPane";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "split-pane",
  title: "SplitPane",
  family: "layout",
  source: "renderer/components/common/SplitPane.tsx",
  exports: ["SplitPane"],
  purpose: "Two regions, side by side or stacked, one with a fixed size and one flexible, each scrolling on its own, with an optional draggable divider. It fills its parent's height, so it is for a full-screen pane layout rather than a block inside a page.",
  useFor: [
    "A master list beside a detail view, where the list keeps its width while the detail changes.",
    "A list that scrolls on its own next to content that scrolls on its own.",
  ],
  notFor: [
    "Two columns of ordinary page content that should not fill the height: use a plain CSS grid.",
    "Three or more regions: nest SplitPane or lay them out with CSS grid.",
    "A drag handle without a size you keep: pass size and onSizeChange together, or the pane stays fixed.",
  ],
  snippet: "<SplitPane label=\"List and detail\" size={w} onSizeChange={setW} min={160} max={480}\n  start={<NoteList />} end={<NoteEditor />} />\n// stacked, the end pane fixed: orientation=\"column\" fixed=\"end\"",
  specimens: [
    {
      label: "Default start width", wide: true,
      render: () => (
        <div style={{ height: 180 }}>
          <SplitPane
            label="Sample split"
            start={<p className="styleguide-muted">Start column, 280px by default</p>}
            end={<p>End column takes the rest of the width.</p>}
          />
        </div>
      ),
    },
    {
      label: "Narrow start", wide: true,
      render: () => (
        <div style={{ height: 180 }}>
          <SplitPane
            label="Narrow sample"
            startWidth="160px"
            start={<p className="styleguide-muted">A 160px start column</p>}
            end={<p>The end column keeps the rest.</p>}
          />
        </div>
      ),
    },
    {
      label: "Draggable, side by side", wide: true,
      render: () => (
        <Live initial={220}>{(w, set) => (
          <div style={{ height: 180 }}>
            <SplitPane label="Draggable row" size={w} onSizeChange={set} min={120} max={420}
              start={<p className="styleguide-muted">{w}px. Drag the line, or focus it and use arrow keys.</p>}
              end={<p>The end column keeps the rest.</p>} />
          </div>
        )}</Live>
      ),
    },
    {
      label: "Draggable, stacked, end fixed", wide: true,
      render: () => (
        <Live initial={80}>{(h, set) => (
          <div style={{ height: 220 }}>
            <SplitPane label="Draggable column" orientation="column" fixed="end" size={h} onSizeChange={set} min={48} max={160}
              start={<p>The start pane flexes.</p>}
              end={<p className="styleguide-muted">{h}px. Arrow keys step 16, Shift 64, Home and End jump.</p>} />
          </div>
        )}</Live>
      ),
    },
  ],
  notes: [
    "Both columns scroll on their own when their content is taller than the pane.",
    "Changing startWidth animates the columns (off under reduced motion), so a collapse toggle shows what moved. A collapsible sidebar can use startAs=\"aside\" and startId for the toggle's aria-controls.",
  ],
} satisfies CatalogueEntry;
