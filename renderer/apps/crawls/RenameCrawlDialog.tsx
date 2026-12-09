import { useState } from "react";
import { FormDialog } from "../../components/common/FormDialog";
import { TextField } from "../../components/common/TextField";
import { validName } from "./crawlsModel";

/** One text field: the crawl's name, 1 to 120 characters. */
export function RenameCrawlDialog({ name, onSave, onClose }: {
  name: string; onSave(name: string): Promise<boolean>; onClose(): void;
}) {
  const [draft, setDraft] = useState(name);
  return (
    <FormDialog title="Rename crawl" size="sm" saveLabel="Save name" invalid={!validName(draft)}
      patch={() => (draft.trim() === name ? null : draft.trim())} onSave={onSave} onClose={onClose}>
      <TextField label="Name" value={draft} onChange={setDraft} maxLength={120} autoFocus />
    </FormDialog>
  );
}
