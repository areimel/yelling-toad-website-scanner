import { useState } from "react";
import { hasOutputs, type OutputSpec } from "../../../shared/crawl/outputs";
import { FormDialog } from "../../components/common/FormDialog";
import { OutputChoices } from "../../components/crawl/OutputChoices";
import { DEFAULT_SITEMAP_FORMATS, settingsToSpec } from "../../components/crawl/outputRowModel";
import { useAttempt } from "../../hooks/useAttempt";
import { useSettings } from "../../hooks/useSettings";
import { useShell } from "../../shell/ShellContext";

interface Props { crawlId: string; crawlName: string; onClose(): void }

/** Pick what to make from a finished crawl. Starts from the Output choices in Settings; nothing is saved back. */
export function MakeOutputsDialog({ crawlId, crawlName, onClose }: Props) {
  const [settings] = useSettings();
  const [spec, setSpec] = useState<OutputSpec>(() => {
    const s = settingsToSpec(settings);
    return hasOutputs(s) ? s : { reportMd: true, reportPdf: false, sitemap: { formats: [...DEFAULT_SITEMAP_FORMATS], all: false } };
  });
  const attempt = useAttempt();
  const { toast } = useShell();

  return (
    <FormDialog title={`Make outputs for ${crawlName}`} size="md" saveLabel="Make outputs" invalid={!hasOutputs(spec)}
      patch={() => spec} onClose={onClose}
      onSave={async (s) => {
        const ok = await attempt("make the outputs", () => window.app.invoke("outputs:make", { crawlId, spec: s }));
        if (ok) toast("info", "Making outputs. They appear in Reports when ready.");
        return ok;
      }}>
      <OutputChoices value={spec} onChange={setSpec} showLabel={false} />
      {!hasOutputs(spec) && <p className="reports-hint">Tick at least one output.</p>}
    </FormDialog>
  );
}

