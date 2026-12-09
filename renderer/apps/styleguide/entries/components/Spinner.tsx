import { Button } from "../../../../components/common/Button";
import { Spinner } from "../../../../components/common/Spinner";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "spinner",
  title: "Spinner",
  family: "feedback",
  source: "renderer/components/common/Spinner.tsx",
  exports: ["Spinner"],
  purpose: "A segment bar of four accent blocks that light up in turn; it shows work is under way and the screen cannot show a result yet. It has a required label, which is read to screen readers. It is the only looping motion in the app.",
  useFor: [
    "Whole-screen loading: the notes list, the system sheet and a lazy screen while it loads.",
    "A request in progress beside its control, such as a refresh.",
  ],
  notFor: [
    "A load that has a known length or a percentage: a bar would say how far it has got, a spinner cannot.",
    "A save or a click that finishes at once: show the result or a toast.",
    "Decoration in an empty state: use an Icon.",
  ],
  snippet: "<Spinner label=\"Refreshing\" />\n<Button variant=\"quiet\" disabled aria-busy>{busy && <Spinner label=\"Refreshing\" />}Refreshing</Button>",
  specimens: [
    {
      label: "Default",
      render: () => (
        <div className="styleguide-row">
          <Spinner label="Loading notes" />
        </div>
      ),
    },
    {
      label: "Beside text",
      render: () => (
        <div className="styleguide-row">
          <Spinner label="Refreshing" />
          <span className="styleguide-muted">Fetching the stories</span>
        </div>
      ),
    },
    {
      label: "In a button",
      render: () => (
        <div className="styleguide-row">
          <Button variant="quiet" disabled aria-busy>
            <Spinner label="Refreshing" />
            Refreshing
          </Button>
        </div>
      ),
    },
    {
      label: "Loading a screen", wide: true,
      render: () => (
        <div className="styleguide-row">
          <Spinner label="Loading the sheet" />
          <Spinner label="Loading Settings" />
        </div>
      ),
    },
  ],
  notes: [
    "Each block is 6 by 12 pixels. A stylesheet can shrink it by setting --spinner-seg; there is no size prop. With reduced motion the blocks stop at stepped opacities.",
  ],
} satisfies CatalogueEntry;
