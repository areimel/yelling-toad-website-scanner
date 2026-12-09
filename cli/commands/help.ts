// `help [command]`, `--help`, `<command> --help` and a bare `yelling-toad`: text built from the command table.
// Text on stdout, also when piped (people pipe help into a pager). With an explicit `--json` it is the structure
// `schema` prints: `{ name, version, commands: [...], globalFlags }` for `help`, `{ name, version, commands: [the one] }`
// for `help <command>`.
import { brand } from "../../shared/brand";
import { BIN } from "../bin";
import { COMMAND_NAMES, GLOBAL_FLAGS, commandDef, isCommandName, type CommandName, type FlagDef } from "../commandTable";
import type { Context } from "../context";
import { CliError } from "../errors";
import type { ParsedCommand } from "../args";
import { CLI_VERSION } from "../version";
import { commandSchema, globalFlagsSchema } from "./schema";


/** `<url>` / `[command]` for a command's positionals. */
const positionalsText = (name: CommandName): string =>
  commandDef(name).positionals.map((p) => (p.required ? `<${p.name}>` : `[${p.name}]`)).join(" ");

function flagUsage(f: FlagDef): string {
  const short = f.short ? `-${f.short}, ` : "    ";
  if (f.type === "boolean") return `${short}--${f.name}`;
  const value = f.choices && f.choices.length <= 4 ? f.choices.join("|") : f.valueName ?? (f.type === "number" ? "n" : "value");
  return `${short}--${f.name} <${value}>`;
}

function flagHelp(f: FlagDef): string {
  const extra = f.default !== undefined && f.type !== "boolean" ? ` (default: ${String(f.default)})` : "";
  return `${f.description}${extra}`;
}

/** Two columns, the left one padded to its longest entry (capped so long flags do not push everything right). */
function columns(rows: readonly (readonly [string, string])[], indent = "  "): string {
  const width = Math.min(32, Math.max(0, ...rows.map(([a]) => a.length)));
  return rows.map(([a, b]) => (a.length > width ? `${indent}${a}\n${indent}${" ".repeat(width)}  ${b}` : `${indent}${a.padEnd(width)}  ${b}`)).join("\n");
}

export function generalHelp(): string {
  const commands = COMMAND_NAMES.map((n) => [`${n} ${positionalsText(n)}`.trim(), commandDef(n).summary] as const);
  return [
    `${brand.name} ${CLI_VERSION}: ${brand.tagline}`,
    "",
    `Usage: ${BIN} <command> [options]`,
    "",
    "Commands:",
    columns(commands),
    "",
    "Global options (before or after the command):",
    columns(GLOBAL_FLAGS.map((f) => [flagUsage(f), flagHelp(f)] as const)),
    "",
    "A crawl id may be the full id, a unique prefix of 4 or more characters, or `latest`.",
    `Output is JSON when stdout is not a terminal; \`${BIN} schema\` describes it for scripts and agents.`,
    `Run \`${BIN} help <command>\` for a command's options.`,
  ].join("\n");
}

export function commandHelp(name: CommandName): string {
  const def = commandDef(name);
  const parts = [
    `Usage: ${BIN} ${name}${def.positionals.length ? ` ${positionalsText(name)}` : ""}${def.flags.length ? " [options]" : ""}`,
    "",
    def.summary,
    ...(def.description ? [def.description] : []),
  ];
  if (def.positionals.length) parts.push("", "Arguments:", columns(def.positionals.map((p) => [`<${p.name}>`, p.description] as const)));
  if (def.flags.length) {
    parts.push("", "Options:", columns(def.flags.map((f) => [flagUsage(f), flagHelp(f)] as const)));
    const long = def.flags.filter((f) => f.choices && f.choices.length > 4).map((f) => `--${f.name}`);
    if (long.length) parts.push(`  The values of ${long.join(", ")} are listed by \`${BIN} schema\`.`);
  }
  parts.push("", `Global options: see \`${BIN} help\`.`);
  if (def.examples.length) parts.push("", "Examples:", ...def.examples.map((e) => `  ${e}`));
  return parts.join("\n");
}

export async function help(ctx: Context, args: ParsedCommand<"help">): Promise<number> {
  const topic = args.positionals.command;
  if (topic !== undefined && !isCommandName(topic)) {
    throw new CliError("USAGE", `Unknown command '${topic}'`, `The commands are: ${COMMAND_NAMES.join(", ")}.`);
  }
  if (ctx.flags.json) {
    const doc = {
      name: BIN, version: CLI_VERSION,
      commands: (topic === undefined ? COMMAND_NAMES : [topic]).map(commandSchema),
      ...(topic === undefined ? { globalFlags: globalFlagsSchema() } : {}),
    };
    ctx.out.result(doc, () => "");
    return 0;
  }
  ctx.out.text(topic === undefined ? generalHelp() : commandHelp(topic));
  return 0;
}
