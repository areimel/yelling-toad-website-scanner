import { Field } from "../../../../components/common/Field";
import { Popover } from "../../../../components/common/Popover";
import { Switch } from "../../../../components/common/Switch";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "popover",
  title: "Popover",
  family: "overlays",
  source: "renderer/components/common/Popover.tsx",
  exports: ["Popover"],
  purpose: "An icon button that opens a small non-modal panel of controls under it. Use it for a few related settings that should stay out of the way until asked for and take effect at once.",
  useFor: [
    "An appearance menu in the title bar with mode and style controls.",
    "A short group of switches or fields that does not deserve a dialog.",
  ],
  notFor: [
    "Choosing one value from a list: use Dropdown.",
    "A form that needs Save and Cancel, or that must block the page: use FormDialog.",
    "A hint on hover: use the title attribute.",
  ],
  snippet: "<Popover icon=\"settings\" label=\"Appearance\" openOnHover>\n  <Field label=\"Dark\">...</Field>\n</Popover>",
  specimens: [
    { label: "Closed", render: () => <Popover icon="settings" label="Appearance">Content</Popover> },
    {
      label: "Opens on hover (live: rest the mouse on it)", minHeight: 150,
      render: () => (
        <Popover icon="settings" label="Appearance" align="start" openOnHover>
          <Live initial={true}>{(on, set) => <Field label="Follow the system"><Switch checked={on} label="Follow the system" onChange={set} /></Field>}</Live>
        </Popover>
      ),
    },
    {
      label: "Open, aligned to the end", minHeight: 150,
      render: () => (
        <div style={{ display: "flex", justifyContent: "flex-end", minWidth: 288 }}>
          <Popover icon="settings" label="Appearance" defaultOpen>
            <Live initial={true}>{(on, set) => <Field label="Follow the system"><Switch checked={on} label="Follow the system" onChange={set} /></Field>}</Live>
            <Live initial={false}>{(on, set) => <Field label="Soft contrast"><Switch checked={on} label="Soft contrast" onChange={set} /></Field>}</Live>
          </Popover>
        </div>
      ),
    },
    {
      label: "Open, aligned to the start", notInUse: true, minHeight: 150,
      render: () => (
        <Popover icon="settings" label="Appearance" align="start" defaultOpen>
          <Live initial={true}>{(on, set) => <Field label="Follow the system"><Switch checked={on} label="Follow the system" onChange={set} /></Field>}</Live>
        </Popover>
      ),
    },
    {
      label: "Text trigger, opening upward (side=\"top\"; for the footer)", minHeight: 150,
      render: () => (
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "flex-end", minHeight: 130 }}>
          <Popover trigger="CPU 12% · RAM 310 MB" label="Performance" side="top" align="end" openOnHover defaultOpen>
            <span>Breakdown by process group</span>
          </Popover>
        </div>
      ),
    },
  ],
  notes: [
    "trigger replaces the icon with any inline content, such as text (the footer's performance readout); give it a label for the accessible name. side=\"top\" opens the panel above the trigger, for a trigger at the foot of the window.",
    "Opening it moves focus to the first control; Escape closes it and returns focus to the button. An open Dropdown inside closes first.",
    "A click outside closes it. defaultOpen exists for this page only.",
    "openOnHover (the title bar's Appearance menu) also opens it while a mouse rests on the button, without moving focus, and closes it a moment after the mouse leaves the button and panel. A click pins it open; it stays open while focus is inside it.",
  ],
} satisfies CatalogueEntry;
