# Job queue and scheduled crawls: design

Date: 2026-12-10. Status: approved by the owner as a plan; this is the written design.

## Intent

Large crawls take a long time, and the app refuses a second crawl while one runs. The owner wants to line crawls up so
they run one after another without supervision and without several crawls loading the machine at once, and to set a
crawl to run later or on a repeat, "like setting up a Google Calendar event".

## Goals

- A queue of crawls waiting their turn. The next one starts by itself when the running one ends.
- Schedules: once at a date and time, or repeating daily, weekly on chosen weekdays, or monthly, every N, with an
  optional end date. A schedule that comes due puts a job in the queue.
- One Jobs screen with a Queue tab and a Schedules tab; adding to the queue from the ordinary start form.

## Non-goals

Running crawls in parallel; "Start at login"; settings per job (a job is an address and a mode); command line
commands for the queue or schedules; catching up on missed runs.

## Anti-goals

- A crawl that starts by surprise: at launch, or right after the owner paused one.
- A queue or schedule that can start a crawl the manual path would refuse (the address rules, the CLI's lock).
- Weakening the one-crawl rule or the lock file to get there.

## Constraints

- `crawlManager.ts` owns one `current` session; `crawl.lock` names one crawl; the CLI reads both. Unchanged.
- Main is the only clock that runs while the window is hidden. The app quits when its window closes unless
  "Close to tray" is on, so schedules run only while the app is open or in the tray.
- Project rules: one source of truth, pure logic in tested `*Core.ts`/`*Model.ts`, files under about 300 lines,
  tokens only, common components first, crawled and page-supplied text is hostile, main validates everything.

## Decisions taken with the owner

| Question | Decision |
| --- | --- |
| Parallelism | One after another now; shaped so a later "run up to N" setting needs no redesign |
| App not running | Schedules fire only while the app runs. A missed run is skipped, never caught up |
| Screens | One new Jobs sheet (sheet 3) with Queue and Schedules tabs |
| What a job carries | Address and mode only; the rest comes from Settings when the job starts |

## Approaches

- **A. New statuses on crawl records** (`queued`, `scheduled`). Fewest files, but every crawl record is assumed to have
  a crawl file; the CLI, reconcile, `heal()` and the Crawls list would all need exceptions. Rejected.
- **B. Two main-owned collections and a pump on top of the manager (chosen).** The manager keeps its one-crawl rule; a
  queue module starts the next job from the manager's end-of-run hook; a schedule runner feeds the queue.
- **C. Rewrite the manager for N parallel crawls.** Touches the lock format, render pool, power save, tray and the
  progress channel. Its own batch later; B's `pickStartable` already takes `maxParallel`.

## Data

Contracts: `shared/jobs/types.ts`, `shared/collections/jobs.ts`, `shared/collections/schedules.ts`.

- **`jobs`** (array order is run order, `max` 200): `startUrl`, `mode`, `source` (`manual` | `schedule`),
  `scheduleId`, `lastError`.
- **`schedules`** (`max` 200): `name`, `startUrl`, `mode`, `enabled`, the rule (`date`, `time`, `repeat`, `every`,
  `weekdays`, `endDate`), and main-owned `nextRunAt`, `lastRunAt`, `lastMissedAt`.
- The rule's `date` and `time` are local wall-clock strings. `weekdays` is a bitmask (bit 0 Sunday); 0 on a weekly
  rule means the weekday of `date`. Monthly runs on the day of month of `date`, or the last day of a shorter month.
  "Every N weeks" counts weeks from the week (Sunday to Saturday) containing `date`.
- Both `heal()`s pass the address through `parseStartUrl` and drop the record if it fails.
- SQLite: a `TableDef` each, `IMPORT_ORDER`, one appended migration `003_jobs.ts`.
- Page writes (`crawlDataPolicy.ts`): on `jobs` only `remove` and `reorder`; on `schedules` none. Main owns the rest.
- Export and import carry `schedules` but not `jobs`. Every schedule arrives from an import switched off
  (`switchOffSchedules`), with no `nextRunAt`: a file from somewhere else must not start crawls by itself. Turning one
  on computes its next run from the rule. Reset clears both.

## Behaviour

**Queue** (`electron/features/jobs/jobQueue.ts`, pure part `jobQueueCore.ts`).

- `pump()` runs after: a crawl ends, a job is added, hold is lifted, startup, and the CLI's crawl going away. It asks
  `pickStartable({jobs, running, maxParallel: 1, held, suspended, cliBusy})`; for the job it returns, it removes the
  job from the queue and calls the existing `startCrawl({url, mode})`.
- A job with `lastError` set is not picked; it stays until removed or retried. Retry (`jobs:retry`) clears the error
  in place, so the job keeps its position and its source, and pumps.
- If `startCrawl` refuses because the CLI holds the lock or a crawl is already running, the job is put back at the
  head unchanged. Any other failure puts it back with `lastError` (clipped to 200) and the pump goes on to the next.
- **Hold.** In memory, not saved. It applies to every job, scheduled ones included. Set with reason `paused` when a
  run ends `paused` (the owner pressed Pause) while jobs wait (with an empty queue no hold is set: a hold nobody can
  see would silently stall a schedule that comes due later). A run that ends `done`, `stopped` or `failed` never
  holds: the queue goes on. Also set with
  `startup` at launch when jobs are left over, and with `manual` from the Queue tab. Lifted by "Continue queue"
  (`jobs:hold false`), by starting or resuming any crawl by hand, and when the queue becomes empty. A run that ends
  `interrupted` holds like a pause: a pause or stop sent during analysis ends that way (at shutdown the queue is
  suspended anyway).
- **Suspended.** Set by `resetCrawls`, `shutdownCrawls` and quit before they drain; nothing starts after it. Reset
  clears it again when it is done (the app lives on); shutdown never does.
- A crawl started by hand while nothing runs starts at once, ahead of the queue. `jobs:add` while nothing runs and
  the queue is not held starts that job at once through the same pump.
- `jobs:add` returns the job id; the start form shows "Added to the queue".

**Schedule runner** (`scheduleRunner.ts`, pure part `scheduleRunnerCore.ts`).

- A check every 30 s (unref'd interval) and on `powerMonitor` `resume`, and once at startup.
- `duePlan(schedules, now, waitingScheduleIds)` returns per schedule one of: nothing; **run** (due, and at most
  `MISSED_AFTER_MS` = 5 min late): queue a job, set `lastRunAt`; **missed** (due, later than that): set
  `lastMissedAt` to the missed time. Both then set `nextRunAt = nextOccurrence(rule, now)`; when that is null (a
  one-off, or past `endDate`) the schedule is switched off (`enabled: false`, `nextRunAt: null`).
- A due schedule whose earlier job still waits in the queue does not queue a second one; its `nextRunAt` still moves on.
- `saveSchedule` validates in main (`parseStartUrl`, the rule through `heal`), sets `nextRunAt` from the rule when
  enabled, else null. A one-off whose time is already past is refused: "That time has already passed."
- `runScheduleNow` queues a job and sets `lastRunAt`; `nextRunAt` is unchanged.
- The crawl a scheduled job starts is an ordinary crawl record; the existing "Crawl finished" notification covers it.

- The same address may be queued more than once, and a queued job waits as long as it must: a scheduled job that
  sat behind a long crawl still runs, however late.
- Fetch types (the tick boxes on the start form) are ordinary settings, saved when the form is submitted. A queued or
  scheduled job does not carry them: like every other setting, they are read when the job starts.
- `nextRunAt` is computed when a schedule is saved, when it runs, at startup and when the machine wakes. A change of
  the system time zone while the app runs is picked up only at the next of those.

## IPC

New part `jobs` (`shared/ipc/jobs.ts`): `jobs:add`, `jobs:retry`, `jobs:hold`, `jobs:status`, `jobs:save-schedule`,
`jobs:remove-schedule`, `jobs:run-schedule`, and the event `jobs:status-changed`. Validators in
`electron/ipc/jobsArgs.ts` (address <= 2048, mode, record ids, the rule's fields by shape). `jobs:add` and
`jobs:save-schedule` are, with `crawl:start`, the only channels that take an address from the page.

## Screens

- **Jobs sheet** (`renderer/apps/jobs/`, after `crawler` in `BASE_APPS`, icon `clock`, command `jobs.newSchedule`).
- **Queue tab.** The running crawl (name, status, Open). The hold strip when held, with its reason in words and
  "Continue queue"; otherwise a quiet "Hold queue" button when jobs wait. The waiting jobs, numbered in run order:
  address, mode, source ("From schedule: <name>", or "From a deleted schedule"), `lastError` in the danger tone with Retry, Move up, Move down,
  Remove. An add row reusing `StartForm`. Empty state: "Nothing is waiting. Add a crawl here or from the start form
  while another is running."
- **Schedules tab.** A line: "Schedules run while Yelling Toad is open or in the tray. A run missed while it was
  closed is skipped." Rows: name and address; the rule in words; a seven-cell week strip (which weekdays it fires;
  all seven for daily, the start date's for once and monthly shown as text instead); "Next: Tomorrow 09:00",
  "Missed 9 Dec" or "Off"; a Switch; Run now, Edit, Delete (confirm). "New schedule" opens the dialog.
- **Schedule dialog** (`FormDialog`): Address, Raw or Rendered, Name (placeholder: the host), Starts (date and time),
  Repeat (Does not repeat, Daily, Weekly, Monthly), Every N (hidden for no repeat), weekdays (weekly only), Ends
  (Never, On date), and "Next runs" listing three from `upcoming()`. `TextField` gains `type="time"`.
- **Start form.** While a crawl runs its button reads "Add to queue" and calls `jobs:add`.
- **Home.** Under the running strip, "Up next: <host> and 2 more" with Open queue when jobs wait; a Jobs tile.
- Look: existing tokens and themes only. The one new motif is the week strip, shared by the row and the dialog's
  weekday picker.

## Tests

Unit: recurrence (daily, every N weeks on chosen days, monthly day 31, a DST change, end date, one-off), `duePlan`,
`pickStartable`, both specs, the data policy, the validators, the page models, the time labels. e2e
(`e2e/jobs.spec.ts`, both store backends): three crawls run in order from the queue; pause holds and Continue
resumes the queue; a schedule made in the dialog shows its rule and next run, and Run now queues a job; a relaunch
with a job waiting shows the queue held.

## Left to the builder

File splits inside `renderer/apps/jobs/`; exact copy beyond the strings above; the icon's path; whether the tray
tooltip mentions the number waiting.

## Calls made without the owner

Listed in the approved plan and repeated here: the CLI is untouched; hold after a pause and at launch; the 5 minute
grace; manual starts jump the queue; Move up and Move down instead of drag; monthly clamps to the last day; schedules
are exported and jobs are not.

## Known gaps

Not verifiable without a person: a schedule firing on a real clock hours later, the machine sleeping through a run,
close to tray while a schedule comes due.
