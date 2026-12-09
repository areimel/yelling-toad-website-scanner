import { Button } from "../../../../components/common/Button";
import { EmptyState } from "../../../../components/common/EmptyState";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "empty-state",
  title: "EmptyState",
  family: "feedback",
  source: "renderer/components/common/EmptyState.tsx",
  exports: ["EmptyState"],
  purpose: "What a screen or region shows when there is nothing to list: it says what is missing and offers the first action. Also used for load failures and a crashed screen.",
  useFor: [
    "A list with no records yet: No notes yet, with Add a note.",
    "A filter that matches nothing: No notes match, with Clear filters.",
    "A load failure: Notes could not be loaded, with Try again.",
  ],
  notFor: [
    "A short in-place hint inside a popup list, such as the palette's no-match line: use a plain status paragraph.",
    "Transient news about an action: use Toast.",
    "A field that has no value yet: leave it empty or use a placeholder.",
  ],
  snippet: "<EmptyState icon=\"folder\" title=\"No notes yet\"\n  body=\"Write the first one.\"\n  action={<Button variant=\"primary\" icon=\"plus\">Add a note</Button>} />",
  specimens: [
    { label: "Title only", wide: true, render: () => <EmptyState title="This note is not in the list" /> },
    { label: "With icon", wide: true, render: () => <EmptyState icon="folder" title="This note is not in the list" /> },
    {
      label: "With body", wide: true,
      render: () => <EmptyState title="No snippets yet" body="Save text you paste often and it will be here." />,
    },
    {
      label: "With action", wide: true,
      render: () => (
        <EmptyState icon="search" title="No notes match" body="Nothing fits the search and filters you have set."
          action={<Button variant="quiet" icon="close">Clear filters</Button>} />
      ),
    },
    {
      label: "Long body", wide: true,
      render: () => (
        <EmptyState icon="warning" title="This screen stopped working"
          body="Something went wrong while drawing it: Cannot read properties of undefined (reading 'folder'). Your saved data is not affected."
          action={<Button variant="quiet" icon="refresh">Try again</Button>} />
      ),
    },
  ],
  notes: [
    "Copy convention: the title is a plain statement of what is missing (No notes yet, No notes match, Notes could not be loaded), not an apology. The body says what to do or what is unaffected, in full sentences. The action names the next step in sentence case: Add a note, Clear filters, Try again, Go home.",
    "Use a primary button when the action creates the first record, a quiet one for recovery (Try again, Clear filters, All notes).",
  ],
} satisfies CatalogueEntry;
