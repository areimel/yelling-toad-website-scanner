import { Button } from "../../../../components/common/Button";
import { IconButton } from "../../../../components/common/IconButton";
import { Segmented } from "../../../../components/common/Segmented";
import { TextField } from "../../../../components/common/TextField";
import { Toolbar } from "../../../../components/common/Toolbar";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";

const FEEDS = [{ value: "top", label: "Top" }, { value: "new", label: "New" }, { value: "best", label: "Best" }];

export const entry = {
  id: "toolbar",
  title: "Toolbar",
  family: "layout",
  source: "renderer/components/common/Toolbar.tsx",
  exports: ["Toolbar"],
  purpose: "The bar of controls across the top of a screen or a page section, with a hairline under it. Its children sit on the left; end content is pushed to the right edge.",
  useFor: [
    "The News bar: the feed choice on the left, the Refresh button and a spinner in end.",
    "The Notes editor bar and the Editor's file bar, with actions at the end.",
    "Any row of controls that belongs to a screen rather than to one form or dialog.",
  ],
  notFor: [
    "A plain row of buttons inside a card, a dialog or a form: use a span with className btn-row (shown below).",
    "A set of choices that switch a mode: use Segmented.",
    "A title above a group of controls: use SectionHead.",
  ],
  snippet: "<Toolbar label=\"News\" end={<IconButton icon=\"refresh\" label=\"Refresh\" onClick={refresh} />}>\n  <Segmented label=\"Feed\" options={FEEDS} value={feed} onChange={setFeed} />\n</Toolbar>",
  specimens: [
    {
      label: "Feed choice, with end content", wide: true,
      render: () => (
        <Live initial="top">
          {(feed, set) => (
            <Toolbar label="News" end={<IconButton icon="refresh" label="Refresh" />}>
              <Segmented label="Feed" options={FEEDS} value={feed} onChange={set} />
            </Toolbar>
          )}
        </Live>
      ),
    },
    {
      label: "Page bar: search and a button", wide: true,
      render: () => (
        <Live initial="">
          {(query, set) => (
            <Toolbar label="Notes" inset="page" end={<Button variant="quiet" icon="plus">Add note</Button>}>
              <TextField type="search" label="Search notes" hideLabel placeholder="Search notes" value={query} onChange={set} />
              <span className="label">{query ? "1 / 6" : "6 / 6"}</span>
            </Toolbar>
          )}
        </Live>
      ),
    },
    {
      label: "Plain bar, no page inset", wide: true,
      render: () => (
        <Toolbar label="Demo">
          <Button variant="quiet">Filter</Button>
          <Button variant="quiet">Sort</Button>
        </Toolbar>
      ),
    },
    {
      label: "Button row, outside a toolbar",
      render: () => (
        <div className="btn-row">
          <Button variant="primary">Save changes</Button>
          <Button variant="quiet">Cancel</Button>
        </div>
      ),
    },
  ],
  notes: [
    "inset=\"page\" adds the screen's side padding and a taller row; the plain form is for a bar inside a panel.",
    "Toolbar is for a screen; btn-row (renderer/styles/layout.css) is the plain wrapping row of buttons anywhere, and it takes the gap from --sp-2.",
  ],
} satisfies CatalogueEntry;
