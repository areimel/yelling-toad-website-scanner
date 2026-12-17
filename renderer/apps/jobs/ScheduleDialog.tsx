import { hostOfUrl, parseStartUrl } from "../../../shared/crawl/startUrl";
import { useMemo, useState } from "react";
import type { Schedule } from "../../../shared/collections/schedules";
import { CRAWL_MODE_OPTIONS } from "../../../shared/crawl/labels";
import { whenLabel } from "../../../shared/format";
import { upcoming } from "../../../shared/jobs/recurrence";
import { REPEATS, SCHEDULE_LIMITS, type Repeat, type ScheduleInput } from "../../../shared/jobs/types";
import { OutputChoices } from "../../components/crawl/OutputChoices";
import { Dropdown } from "../../components/common/Dropdown";
import { Field } from "../../components/common/Field";
import { FormDialog } from "../../components/common/FormDialog";
import { Segmented, type SegmentOption } from "../../components/common/Segmented";
import { TextField } from "../../components/common/TextField";
import { WeekStrip } from "./WeekStrip";
import {
  emptyForm, formError, formFromSchedule, formWeekdays, hasErrors, toggleWeekday, toInput, unitWord, type ScheduleForm,
} from "./scheduleFormModel";

const ENDS: SegmentOption<"never" | "on">[] = [{ value: "never", label: "Never" }, { value: "on", label: "On date" }];
const REPEAT_LABEL: Record<Repeat, string> = { none: "Does not repeat", daily: "Daily", weekly: "Weekly", monthly: "Monthly" };
const REPEAT_OPTIONS = REPEATS.map((value) => ({ value, label: REPEAT_LABEL[value] }));

interface Props {
  /** Set to edit that schedule; unset makes a new one. */
  schedule?: Schedule;
  onSave(input: ScheduleInput): Promise<boolean>;
  onRemove?(): void;
  onClose(): void;
}

/** The schedule form, set up like a calendar event: when it starts, how it repeats, when it ends, and the next runs. */
export function ScheduleDialog({ schedule, onSave, onRemove, onClose }: Props) {
  const [form, setForm] = useState<ScheduleForm>(() => (schedule ? formFromSchedule(schedule) : emptyForm(Date.now())));
  const [touched, setTouched] = useState(false);
  const set = <K extends keyof ScheduleForm>(k: K, v: ScheduleForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = formError(form);
  const input = useMemo(() => toInput(form, schedule?.id), [form, schedule?.id]);
  const shown = touched ? errors : {};
  const repeating = form.repeat !== "none";
  const every = Number(form.every);

  const runs = useMemo(() => {
    if (!input) return null;
    const now = Date.now();
    return upcoming(input, now, 3).map((t) => whenLabel(t, now));
  }, [input]);

  return (
    <FormDialog title={schedule ? "Edit schedule" : "New schedule"} size="md" formClassName="form-grid" saveLabel="Save schedule"
      invalid={hasErrors(errors)} patch={() => input} onSave={onSave} onRemove={onRemove} removeLabel="Delete" onClose={onClose}>
      <div className="form-wide">
        <TextField type="url" label="Address" value={form.url} placeholder="https://example.com" data-autofocus
          error={shown.url} onChange={(v) => { set("url", v); setTouched(true); }} />
      </div>
      <Field label="Fetch pages">
        <Segmented options={CRAWL_MODE_OPTIONS} value={form.mode} label="How pages are fetched" onChange={(v) => set("mode", v)} />
      </Field>
      <TextField label="Name" value={form.name} maxLength={SCHEDULE_LIMITS.name} placeholder={hostOf(form.url)} onChange={(v) => set("name", v)} />

      <TextField type="date" label="Starts on" value={form.date} error={errors.date} onChange={(v) => set("date", v)} />
      <TextField type="time" label="Starts at" value={form.time} error={errors.time} onChange={(v) => set("time", v)} />

      <Field label="Repeat">
        <Dropdown label="Repeat" options={REPEAT_OPTIONS} selected={form.repeat} buttonText={REPEAT_LABEL[form.repeat]}
          onSelect={(v) => set("repeat", v)} />
      </Field>
      {repeating && (
        <div className="jobs-every">
          <TextField type="number" label="Every" value={form.every} min={SCHEDULE_LIMITS.every.min} max={SCHEDULE_LIMITS.every.max}
            error={errors.every} onChange={(v) => set("every", v)} />
          <span className="jobs-unit">{unitWord(form.repeat, Number.isFinite(every) ? every : 1)}</span>
        </div>
      )}

      {form.repeat === "weekly" && (
        <div className="form-wide">
          <Field label="On these days">
            <WeekStrip mask={formWeekdays(form)} label="Run on" onToggle={(d) => set("weekdays", toggleWeekday(formWeekdays(form), d))} />
          </Field>
        </div>
      )}

      {repeating && (
        <>
          <Field label="Ends">
            <Segmented options={ENDS} value={form.ends} label="When the schedule ends" onChange={(v) => set("ends", v)} />
          </Field>
          {form.ends === "on"
            ? <TextField type="date" label="Last day" value={form.endDate} error={errors.endDate} onChange={(v) => set("endDate", v)} />
            : <span />}
        </>
      )}

      <div className="form-wide">
        <Field label="Output">
          <OutputChoices value={form.outputs} showLabel={false} onChange={(v) => set("outputs", v)} />
        </Field>
      </div>

      <div className="form-wide jobs-preview" aria-live="polite">
        <span className="jobs-preview-title">Next runs</span>
        {runs === null ? <p className="jobs-preview-none">Fill in the address and the time to see the next runs.</p>
          : runs.length === 0 ? <p className="jobs-preview-none">No runs: that time has already passed.</p>
          : <ul className="jobs-preview-list">{runs.map((r) => <li key={r}>{r}</li>)}</ul>}
      </div>
    </FormDialog>
  );
}

/** The name a schedule gets when none is typed: the host of its address. */
function hostOf(url: string): string {
  const parsed = parseStartUrl(url);
  return parsed.ok ? hostOfUrl(parsed.url) : "";
}
