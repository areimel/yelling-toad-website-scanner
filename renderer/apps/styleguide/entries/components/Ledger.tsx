import { Button } from "../../../../components/common/Button";
import { Ledger, LedgerRow } from "../../../../components/common/Ledger";
import { StatusDot } from "../../../../components/common/StatusDot";
import type { CatalogueEntry } from "../../types";

export const entry = {
  id: "ledger",
  title: "Ledger",
  family: "display",
  source: "renderer/components/common/Ledger.tsx",
  exports: ["Ledger", "LedgerRow"],
  purpose: "A dense list of hairline-separated rows: a lead (status light or code), a title with one line of muted mono meta, and actions at the right. Denser than List and without a selected state.",
  useFor: [
    "Short panels of dated or coded lines: Recent, Needs attention and Due.",
    "A row whose title opens something (onTitle) and whose actions sit at the end.",
  ],
  notFor: [
    "A selectable list or a listbox: use List.",
    "Rows with several columns of data: use a table-like pattern.",
  ],
  snippet: "<Ledger ariaLabel=\"Recent\">\n  <LedgerRow lead={<StatusDot hideLabel>Active</StatusDot>} title=\"atlas-site\"\n    onTitle={open} meta=\"main, 2 hours ago\" />\n</Ledger>",
  specimens: [
    {
      label: "Recent", wide: true,
      render: () => (
        <Ledger ariaLabel="Recent">
          <LedgerRow lead={<StatusDot tone="accent" hideLabel>Active</StatusDot>} title="atlas-site" onTitle={() => {}} meta="main, 2 hours ago" end={<Button>Editor</Button>} />
          <LedgerRow lead={<StatusDot tone="muted" hideLabel>Paused</StatusDot>} title="quiet-garden" onTitle={() => {}} meta="~/code/clients/quiet-garden, opened yesterday" />
        </Ledger>
      ),
    },
    {
      label: "Needs attention, tone and muted", wide: true,
      render: () => (
        <Ledger ariaLabel="Needs attention">
          <LedgerRow tone="danger" lead="MISSING" title="vanished" meta="file not found" />
          <LedgerRow lead="DIRTY" title="harbor-api" onTitle={() => {}} meta="uncommitted changes on main" />
          <LedgerRow muted lead="OLD" title="old-brochure" meta="archived, last commit 14 months ago" />
        </Ledger>
      ),
    },
    {
      label: "Due dates with codes", wide: true,
      render: () => (
        <Ledger ariaLabel="Due">
          <LedgerRow lead="T-12" title="Atlas relaunch" meta="Harbor Studio" />
          <LedgerRow lead="T-31" title="Quiet garden" meta="Northwind, WP Engine" />
        </Ledger>
      ),
    },
  ],
  notes: [
    "Rows have the control height as a minimum and the hover wash; the meta line is cut with an ellipsis.",
    "A lead string is shown in mono; pass a StatusDot with hideLabel for a light.",
    "The ledger is a size container: under 360px wide, a row with actions puts them on a line of their own (a narrow sidebar).",
    "Styles are in renderer/styles/instruments.css (ledger).",
  ],
} satisfies CatalogueEntry;
