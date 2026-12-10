import type { Schedule } from "../../../shared/collections/schedules";
import { describeRule, effectiveWeekdays } from "../../../shared/jobs/recurrence";
import { Button } from "../../components/common/Button";
import { Switch } from "../../components/common/Switch";
import { WeekStrip } from "./WeekStrip";
import { showsStrip, stateText } from "./scheduleFormModel";

interface Props {
  schedule: Schedule; now: number;
  onToggle(on: boolean): void; onRun(): void; onEdit(): void; onDelete(): void;
}

/** One schedule: what it crawls, when it fires, when it fires next, and its actions. */
export function ScheduleRow({ schedule: s, now, onToggle, onRun, onEdit, onDelete }: Props) {
  const state = stateText(s, now);
  return (
    <li className="jobs-sched-row">
      <span className="jobs-main">
        <span className="jobs-host" title={s.name}>{s.name}</span>
        <span className="jobs-url" title={s.startUrl}>{s.startUrl}</span>
      </span>
      <span className="jobs-rule">
        <span>{describeRule(s)}</span>
        {showsStrip(s.repeat) && <WeekStrip mask={effectiveWeekdays(s)} />}
      </span>
      <span className="jobs-state">
        <span className={state.off ? "jobs-off" : ""}>{state.next}</span>
        {state.missed && <span className="jobs-missed">{state.missed}</span>}
      </span>
      <Switch label={`Run ${s.name} on its schedule`} checked={s.enabled} onChange={onToggle} />
      <span className="jobs-actions">
        <Button variant="link" aria-label={`Run ${s.name} now`} onClick={onRun}>Run now</Button>
        <Button variant="link" aria-label={`Edit ${s.name}`} onClick={onEdit}>Edit</Button>
        <Button variant="link" className="jobs-remove" aria-label={`Delete ${s.name}`} onClick={onDelete}>Delete</Button>
      </span>
    </li>
  );
}
