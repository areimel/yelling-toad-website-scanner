import { Checkbox } from "../../../../components/common/Checkbox";
import { Live } from "../../Live";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "checkbox",
  title: "Checkbox",
  family: "inputs",
  source: "renderer/components/common/Checkbox.tsx",
  exports: ["Checkbox"],
  purpose: "A native checkbox drawn as a 2 px square that fills with the accent when checked. The label is beside it, or kept only as the accessible name.",
  useFor: [
    "Task rows in the Tasks demo (hideLabel when the row shows the text).",
    "A yes/no choice that is saved with a form rather than at once.",
  ],
  notFor: [
    "A setting that takes effect at once: use Switch.",
    "Choosing one of several: use Segmented.",
  ],
  snippet: "<Checkbox checked={done} label=\"Send the checklist\" onChange={setDone} />\n<Checkbox checked={done} label=\"Done\" hideLabel onChange={setDone} />",
  specimens: [
    { label: "Unchecked", render: () => <Live initial={false}>{(on, set) => <Checkbox checked={on} label="Send the checklist" onChange={set} />}</Live> },
    { label: "Checked", render: () => <Live initial={true}>{(on, set) => <Checkbox checked={on} label="Renew the harbor-api domain" onChange={set} />}</Live> },
    { label: "Label hidden", render: () => <Live initial={false}>{(on, set) => <Checkbox checked={on} label="Mark done" hideLabel onChange={set} />}</Live> },
    { label: "Disabled", render: () => <Checkbox checked={false} label="Locked" disabled onChange={() => {}} /> },
  ],
  notes: [
    "The real input is invisible and sits over the box, so keyboard, focus and screen readers use the native control.",
    "Extra input attributes (disabled, name) pass through.",
    "Styles are in renderer/styles/instruments.css (checkbox).",
  ],
} satisfies CatalogueEntry;
