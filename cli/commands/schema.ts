// `schema`: everything a script or an agent needs to drive the CLI, as one JSON document built from the tables the
// app itself uses (commands, views, columns, filters, issues, statuses, error and exit codes). JSON in both modes;
// pretty-printed for a terminal.
import { brand } from "../../shared/brand";
import { COLUMNS } from "../../shared/crawl/columns";
import { ISSUES, ISSUE_GROUPS, SEVERITIES, THRESHOLDS } from "../../shared/crawl/issues";
import { crawlStatusLabel } from "../../shared/crawl/labels";
import { CRAWL_MODES, CRAWL_STATUSES, RESUMABLE } from "../../shared/crawl/status";
import { VIEWS, filterLabel, filtersOfView, isPredicateId } from "../../shared/crawl/views";
import { isFinal } from "../../electron/features/crawl/crawlManagerCore";
import { COMMAND_NAMES, GLOBAL_FLAGS, commandDef, type CommandName, type FlagDef } from "../commandTable";
import type { Context } from "../context";
import { limitsOfFlag } from "../crawlSettingsFlags";
import { ERROR_CODES, ERROR_CODE_IDS, EXIT_CODES } from "../errors";
import type { ParsedCommand } from "../args";
import { CLI_VERSION } from "../version";

/** Bump when a field of this document changes meaning or goes away; adding fields needs no bump. */
export const SCHEMA_VERSION = 1;

const flagJson = (f: FlagDef) => ({
  name: f.name, type: f.type,
  ...(f.short ? { short: f.short } : {}),
  ...(f.choices ? { choices: f.choices } : {}),
  ...(f.default !== undefined ? { default: f.default } : {}),
  ...(f.min !== undefined ? { min: f.min } : {}),
  ...(f.max !== undefined ? { max: f.max } : {}),
  ...(f.setting ? { setting: f.setting } : {}),
  // Config flags: the allowed range; a value outside it is clamped to it with a warning (not refused).
  ...(limitsOfFlag(f) ? { range: limitsOfFlag(f) } : {}),
  description: f.description,
});

/** One command as `schema` and `help --json` print it. */
export function commandSchema(name: CommandName) {
  const d = commandDef(name);
  return {
    name, summary: d.summary, ...(d.description ? { description: d.description } : {}), writes: d.writes,
    positionals: d.positionals, flags: d.flags.map(flagJson), examples: d.examples,
  };
}

export const globalFlagsSchema = () => GLOBAL_FLAGS.map(flagJson);

export function buildSchema() {
  return {
    schemaVersion: SCHEMA_VERSION,
    name: brand.packageName,
    version: CLI_VERSION,
    commands: COMMAND_NAMES.map(commandSchema),
    globalFlags: globalFlagsSchema(),
    views: VIEWS.map((v) => ({
      id: v.id, label: v.label,
      columns: v.columns.map((c) => ({ id: c, label: COLUMNS[c].label, type: COLUMNS[c].type })),
      defaultSort: v.defaultSort,
      filters: filtersOfView(v.id).map((f) => ({ id: f, label: filterLabel(f), kind: isPredicateId(f) ? "predicate" : "issue" })),
    })),
    issues: ISSUES.map((i) => ({ id: i.id, severity: i.severity, group: i.group, label: i.label, help: i.help, view: i.view, phase: i.phase, scope: i.scope })),
    issueGroups: ISSUE_GROUPS,
    severities: SEVERITIES.map((s) => s.id),
    thresholds: THRESHOLDS,
    statuses: CRAWL_STATUSES.map((s) => ({ id: s, label: crawlStatusLabel(s), resumable: RESUMABLE.includes(s), final: isFinal(s) })),
    modes: CRAWL_MODES,
    errorCodes: ERROR_CODE_IDS.map((code) => ({ code, exit: ERROR_CODES[code].exit, hint: ERROR_CODES[code].hint })),
    exitCodes: EXIT_CODES,
  };
}

export async function schema(ctx: Context, _args: ParsedCommand<"schema">): Promise<number> {
  const doc = buildSchema();
  ctx.out.result(doc, () => JSON.stringify(doc, null, 2));
  return 0;
}
