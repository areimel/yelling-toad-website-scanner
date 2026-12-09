import { StatusDot } from "../../../../components/common/StatusDot";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "status-dot",
  title: "StatusDot",
  family: "display",
  source: "renderer/components/common/StatusDot.tsx",
  exports: ["StatusDot", "StatusTone"],
  purpose: "A square light and a mono label that say the state of one object, such as a task's or a service's status. The tone colours the light; the label is the words that say it.",
  useFor: [
    "The status of a record on its card header: Active in accent, Paused or Archived in muted.",
    "A record whose source has gone missing: Missing in danger, which outranks the stored status.",
    "A compact row where the light alone shows and the name next to it carries the label (hideLabel).",
  ],
  notFor: [
    "A tag or a filter chip the owner can click: use Badge.",
    "A result of an action (saved, failed): use Toast, which shows a message and can carry Undo.",
    "A count or a number: use a Badge with count, or plain text.",
  ],
  snippet: "{/* status: { tone, label } from the screen's own rule */}\n<StatusDot tone={status.tone}>{status.label}</StatusDot>\n<StatusDot tone=\"accent\" hideLabel>Active</StatusDot>",
  specimens: [
    {
      label: "Accent, Active",
      render: () => <StatusDot tone="accent">Active</StatusDot>,
    },
    {
      label: "Muted, Paused and Archived",
      render: () => (
        <div className="styleguide-row">
          <StatusDot tone="muted">Paused</StatusDot>
          <StatusDot tone="muted">Archived</StatusDot>
        </div>
      ),
    },
    {
      label: "Danger, missing",
      render: () => <StatusDot tone="danger">Missing</StatusDot>,
    },
    {
      label: "Light only, label hidden",
      render: () => (
        <div className="styleguide-row">
          <StatusDot tone="danger" hideLabel>Missing</StatusDot>
          <StatusDot tone="accent" hideLabel>Active</StatusDot>
          <span className="hint">The name of the record carries the words.</span>
        </div>
      ),
    },
    {
      label: "Success", notInUse: true,
      render: () => <StatusDot tone="success">Synced</StatusDot>,
    },
    {
      label: "A status beside a card header", wide: true,
      render: () => (
        <div className="styleguide-stack">
          <div className="styleguide-row">
            <span className="label">Client sites</span>
            <StatusDot tone="accent">Active</StatusDot>
          </div>
          <div className="styleguide-row">
            <span className="label">Desktop apps</span>
            <StatusDot tone="muted">Archived</StatusDot>
          </div>
        </div>
      ),
    },
  ],
  notes: [
    "The light and the label colour come from the shared tone classes (tone-accent, tone-success, tone-muted, tone-danger in renderer/styles/base.css), which toasts and the stamp use too.",
    "Each screen decides its own tone and label from its data; the component only draws them.",
    "success is not used by any status light yet; the success tone is used by toasts.",
  ],
} satisfies CatalogueEntry;
