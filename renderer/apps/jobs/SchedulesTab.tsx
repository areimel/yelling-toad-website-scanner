import { useMemo, useState } from "react";
import type { Schedule } from "../../../shared/collections/schedules";
import { brand } from "../../../shared/brand";
import type { ScheduleInput } from "../../../shared/jobs/types";
import { Button } from "../../components/common/Button";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import { useAttempt } from "../../hooks/useAttempt";
import { useCollection } from "../../hooks/useCollection";
import { useNow } from "../../hooks/useNow";
import { useCommandHandlers, useShell } from "../../shell/ShellContext";
import { ScheduleDialog } from "./ScheduleDialog";
import { ScheduleRow } from "./ScheduleRow";
import { inputFromSchedule, sortSchedules } from "./scheduleFormModel";
import "./jobsSchedules.css";

/** The dialog's target: a new schedule, or one being edited. */
type Editing = { schedule?: Schedule } | null;

export function SchedulesTab() {
  const { items, status, error, reload } = useCollection("schedules");
  const { confirm } = useShell();
  const [editing, setEditing] = useState<Editing>(null);
  const now = useNow();
  const sorted = useMemo(() => sortSchedules(items), [items]);
  const openNew = () => setEditing({});
  useCommandHandlers({ "jobs.newSchedule": openNew });

  const attempt = useAttempt();
  const save = (input: ScheduleInput) => attempt("save the schedule", () => window.app.invoke("jobs:save-schedule", input));
  async function remove(s: Schedule): Promise<boolean> {
    const ok = await confirm({ title: "Delete this schedule?", body: "Crawls it already ran are kept.", confirmLabel: "Delete schedule", danger: true });
    return ok ? attempt("delete the schedule", () => window.app.invoke("jobs:remove-schedule", s.id)) : false;
  }

  if (status === "loading") return <div className="jobs-tab jobs-center"><Spinner label="Loading schedules" /></div>;
  if (status === "error") {
    return (
      <div className="jobs-tab jobs-center">
        <EmptyState icon="warning" title="Schedules could not be loaded" body={error ?? "The file could not be read."}
          action={<Button onClick={reload}>Try again</Button>} />
      </div>
    );
  }

  return (
    <div className="jobs-tab">
      <div className="jobs-sched-bar">
        <p className="jobs-note">
          Schedules run while {brand.name} is open or in the tray. A run missed while it was closed is skipped.
        </p>
        <Button icon="plus" variant="primary" onClick={openNew}>New schedule</Button>
      </div>
      {sorted.length === 0 ? (
        <div className="jobs-center">
          <EmptyState title="No schedules yet" body="Set a crawl to run once at a date and time, or on a repeat."
            action={<Button icon="plus" onClick={openNew}>New schedule</Button>} />
        </div>
      ) : (
        <ul className="jobs-list" aria-label="Schedules">
          {sorted.map((s) => (
            <ScheduleRow key={s.id} schedule={s} now={now}
              onToggle={(on) => void attempt("change the schedule", () => window.app.invoke("jobs:save-schedule", inputFromSchedule(s, { enabled: on })))}
              onRun={() => void attempt("run the schedule", () => window.app.invoke("jobs:run-schedule", s.id))}
              onEdit={() => setEditing({ schedule: s })} onDelete={() => void remove(s)} />
          ))}
        </ul>
      )}
      {editing && (
        <ScheduleDialog schedule={editing.schedule} onSave={save} onClose={() => setEditing(null)}
          onRemove={editing.schedule ? () => { const s = editing.schedule!; void remove(s).then((gone) => { if (gone) setEditing(null); }); } : undefined} />
      )}
    </div>
  );
}
