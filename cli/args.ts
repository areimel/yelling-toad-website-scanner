// Argument parsing over the command table (node:util parseArgs), and crawl id resolution. Pure, tested.
import { BIN } from "./bin";
import { parseArgs } from "node:util";
import type { Crawl } from "../shared/collections/crawls";
import {
  COMMAND_NAMES, CONFIG_FLAGS, GLOBAL_FLAGS, commandDef, isCommandName,
  type CommandFlags, type CommandName, type CommandPositionals, type FlagDef, type GlobalFlagValues,
} from "./commandTable";
import { CliError } from "./errors";



/** One command's arguments, typed from its table entry: `args.flags["max-urls"]`, `args.positionals.url`. */
export interface ParsedCommand<N extends CommandName = CommandName> {
  name: N;
  positionals: CommandPositionals<N>;
  /** Every flag of the command; defaults applied (booleans default to false). */
  flags: CommandFlags<N>;
  /** Long names of the command's flags that were on the command line (so `config` can say a value came from a flag). */
  given: ReadonlySet<string>;
}

/** The whole command line. A bare `yelling-toad`, `--help` and `-h` become the `help` command; `--version` stays a flag. */
export interface ParsedCli {
  global: GlobalFlagValues;
  command: { [N in CommandName]: ParsedCommand<N> }[CommandName];
}

type Raw = Record<string, string | boolean | undefined>;
type Value = string | number | boolean | undefined;

const usage = (message: string, command?: CommandName): CliError =>
  new CliError("USAGE", message, `Run \`${BIN} help${command ? ` ${command}` : ""}\` for its usage.`);

const optionsOf = (flags: readonly FlagDef[]) =>
  Object.fromEntries(flags.map((f) => [f.name, {
    type: f.type === "boolean" ? "boolean" as const : "string" as const,
    ...(f.short ? { short: f.short } : {}),
  }]));

const flagLabel = (f: FlagDef): string => `--${f.name}`;

/** A flag's raw parseArgs value checked against its definition; undefined when absent. */
function flagValue(f: FlagDef, raw: string | boolean | undefined, command: CommandName | undefined): Value {
  if (raw === undefined) return f.type === "boolean" ? false : f.default;
  if (f.type === "boolean") return raw === true;
  const text = String(raw);
  if (f.type === "number") {
    if (!/^-?\d+$/.test(text.trim())) throw usage(`${flagLabel(f)} needs a whole number, not '${text}'`, command);
    const n = Number(text.trim());
    if (!Number.isSafeInteger(n)) throw usage(`${flagLabel(f)} is out of range: ${text}`, command);
    if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
      throw usage(`${flagLabel(f)} must be between ${f.min ?? "-∞"} and ${f.max ?? "∞"}, not ${n}`, command);
    }
    return n;
  }
  if (f.choices && !f.choices.includes(text)) {
    throw usage(`${flagLabel(f)} must be one of ${f.choices.join(", ")}, not '${text}'`, command);
  }
  return text;
}

/** parseArgs, with its errors turned into USAGE errors that name the command. */
function strictParse(args: string[], flags: readonly FlagDef[], command: CommandName | undefined) {
  try {
    return parseArgs({ args, options: optionsOf(flags), allowPositionals: true, strict: true, tokens: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const unknown = /Unknown option '([^']+)'/.exec(message)?.[1];
    if (unknown !== undefined) {
      const name = unknown.replace(/^-+/, "");
      if (command === "resume" && CONFIG_FLAGS.some((f) => f.name === name)) {
        throw usage(`resume does not take ${unknown}: a resumed crawl keeps the settings it started with`, command);
      }
      throw usage(command ? `Unknown flag ${unknown} for ${command}` : `Unknown flag ${unknown}`, command);
    }
    const missing = /Option '([^']+)' argument missing/.exec(message)?.[1];
    if (missing !== undefined) throw usage(`${missing.replace(/^-\w, /, "")} needs a value`, command);
    const ambiguous = /Option '([^']+)' argument is ambiguous/.exec(message)?.[1];
    if (ambiguous !== undefined) throw usage(`For a value starting with '-', write ${ambiguous}=<value>`, command);
    throw usage(message.split(/\.\s/)[0], command);
  }
}

/**
 * Parses argv (without the node and script paths; one leading `--` is ignored). The command is the first positional; global flags may come
 * before or after it. Throws CliError USAGE for an unknown command or flag, a missing or extra positional, a bad
 * choice or a number that is not a whole number.
 */
export function parseCli(input: readonly string[]): ParsedCli {
  // `pnpm cli -- <args>` hands the `--` on: one leading terminator is dropped (a later one still ends flag parsing).
  const argv = input[0] === "--" ? input.slice(1) : input;
  // Pass 1: find the command among the positionals, knowing only the global flags.
  const loose = parseArgs({ args: [...argv], options: optionsOf(GLOBAL_FLAGS), allowPositionals: true, strict: false, tokens: true });
  const first = loose.tokens.find((t) => t.kind === "positional");
  const name = first?.kind === "positional" ? first.value : "help";
  if (!isCommandName(name)) {
    throw new CliError("USAGE", `Unknown command '${name}'`, `The commands are: ${COMMAND_NAMES.join(", ")}. Run \`${BIN} help\`.`);
  }
  const rest = first?.kind === "positional" ? [...argv.slice(0, first.index), ...argv.slice(first.index + 1)] : [...argv];

  // Pass 2: strict, with the global flags and the command's own.
  const def = commandDef(name);
  const all: readonly FlagDef[] = [...GLOBAL_FLAGS, ...def.flags];
  const parsed = strictParse(rest, all, name);
  const values = parsed.values as Raw;

  const global = Object.fromEntries(GLOBAL_FLAGS.map((f) => [f.name, flagValue(f, values[f.name], name)])) as GlobalFlagValues;
  if (global.json && global["no-json"]) throw usage("--json and --no-json cannot be used together", name);
  if (global["data-dir"] !== undefined && global["data-dir"].trim() === "") throw usage("--data-dir needs a folder", name);

  const flags = Object.fromEntries(def.flags.map((f) => [f.name, flagValue(f, values[f.name], name)]));
  const given = new Set(def.flags.filter((f) => values[f.name] !== undefined).map((f) => f.name));

  const pos = parsed.positionals;
  const positionals: Record<string, string | undefined> = {};
  def.positionals.forEach((p, i) => {
    if (pos[i] === undefined && p.required && !global.help) throw usage(`${name} needs <${p.name}>`, name);
    positionals[p.name] = pos[i];
  });
  if (pos.length > def.positionals.length) throw usage(`Unexpected argument '${pos[def.positionals.length]}'`, name);

  // `<command> --help` is help for that command; a bare `--help` is the general help.
  if (global.help && name !== "help") {
    return { global, command: { name: "help", positionals: { command: name }, flags: {}, given: new Set() } };
  }
  return { global, command: { name, positionals, flags, given } as ParsedCli["command"] };
}

// ---- Crawl ids --------------------------------------------------------------------------------------------------

export const MIN_PREFIX = 4;

/**
 * The record an id argument names: the full 16-hex id, a unique prefix of at least 4 characters (case ignored), or
 * `latest` (the most recent startedAt). Throws NOT_FOUND (no match, too short, or no crawls) or AMBIGUOUS_ID.
 */
export function resolveCrawlId<R extends Pick<Crawl, "id" | "startedAt">>(records: readonly R[], input: string): R {
  const text = input.trim().toLowerCase();
  if (text === "latest") {
    const latest = records.reduce<R | undefined>((best, r) => (best === undefined || r.startedAt > best.startedAt ? r : best), undefined);
    if (latest === undefined) throw new CliError("NOT_FOUND", "There are no saved crawls yet", `Start one with \`${BIN} crawl <url>\`.`);
    return latest;
  }
  const exact = records.find((r) => r.id === text);
  if (exact) return exact;
  if (!/^[0-9a-f]+$/.test(text)) throw new CliError("NOT_FOUND", `'${input}' is not a crawl id`);
  if (text.length < MIN_PREFIX) {
    throw new CliError("NOT_FOUND", `No crawl has the id '${input}'`, `Type at least ${MIN_PREFIX} characters of the id, or \`latest\`.`);
  }
  const matches = records.filter((r) => r.id.startsWith(text));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw new CliError("NOT_FOUND", `No crawl has an id starting with '${input}'`);
  throw new CliError("AMBIGUOUS_ID", `'${input}' matches ${matches.length} crawls: ${matches.slice(0, 5).map((r) => r.id).join(", ")}`);
}
