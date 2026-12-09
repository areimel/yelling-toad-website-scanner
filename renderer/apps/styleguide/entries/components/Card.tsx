import { Button } from "../../../../components/common/Button";
import { Card, CardBody, CardFooter, CardHeader } from "../../../../components/common/Card";
import { StatusDot } from "../../../../components/common/StatusDot";
import type { CatalogueEntry } from "../../types";

const body = <CardBody><p>A short summary of what this record is.</p></CardBody>;

export const entry = {
  id: "card",
  title: "Card",
  family: "display",
  source: "renderer/components/common/Card.tsx",
  exports: ["Card", "CardHeader", "CardBody", "CardFooter"],
  purpose: "A flat, hairline-bordered square for one object that sits in a grid with gaps, such as a record. Compose it from a header strip, a body and a footer of actions.",
  useFor: [
    "A record on a grid (as a list item) with its category, status light and action buttons.",
    "A summary tile on a home screen.",
    "Muting a card whose source is missing and marking the one deep-linked card as selected.",
  ],
  notFor: [
    "A whole page of facts: use KeyValue rows inside a Panel.",
    "A boxed group of settings or form fields: use Panel.",
    "A single row in a short list: use ListRow.",
  ],
  snippet: "<Card as=\"li\" muted={item.missing} selected={revealed} aria-label={item.name}>\n  <CardHeader start={item.category}\n    end={<StatusDot tone=\"accent\">Active</StatusDot>} />\n  <CardBody><h3>{item.name}</h3></CardBody>\n  <CardFooter><Button variant=\"quiet\">Open</Button></CardFooter>\n</Card>",
  specimens: [
    {
      label: "Header, body and footer", width: 320,
      render: () => (
        <Card aria-label="app-template">
          <CardHeader start="Desktop apps" end={<StatusDot tone="accent">Active</StatusDot>} />
          <CardBody><h3>app-template</h3><p>A short summary of what this record is.</p></CardBody>
          <CardFooter><Button variant="quiet" icon="editor">Editor</Button><Button variant="quiet" icon="copy">Copy</Button></CardFooter>
        </Card>
      ),
    },
    { label: "Body only", width: 320, render: () => <Card aria-label="Body only">{body}</Card> },
    {
      label: "Header start only", width: 320,
      render: () => <Card aria-label="Header start only"><CardHeader start="01 / Personal" />{body}</Card>,
    },
    {
      label: "Muted (missing source)", width: 320,
      render: () => (
        <Card muted aria-label="old-site">
          <CardHeader start="Client sites" end={<StatusDot tone="danger">Missing</StatusDot>} />
          <CardBody><h3>old-site</h3><p>The source was moved or renamed.</p></CardBody>
        </Card>
      ),
    },
    {
      label: "Selected", width: 320,
      render: () => (
        <Card selected aria-label="app-template">
          <CardHeader start="Desktop apps" end={<StatusDot tone="muted">Paused</StatusDot>} />
          {body}
        </Card>
      ),
    },
    {
      label: "As a list item", width: 320,
      render: () => (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          <Card as="li" aria-label="website">{body}</Card>
        </ul>
      ),
    },
    { label: "As a section", width: 320, notInUse: true, render: () => <Card as="section" aria-label="Section card">{body}</Card> },
  ],
  notes: [
    "Only as=\"li\" is used (a record card on a grid); article is the default and section and div are unused.",
    "The card is not clickable itself: the name inside it is the button, so give the card an aria-label.",
  ],
} satisfies CatalogueEntry;
