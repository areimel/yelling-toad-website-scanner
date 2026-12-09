// Human text or JSON, decided once per run. Results go to stdout; info, warnings, errors and the progress bar go to
// stderr, so `yelling-toad ... | jq` always gets clean JSON on stdout.
import type { CliError } from "../errors";
import { createAnsi, type Ansi } from "./ansi";
import { safeText } from "./safeText";

/** The minimum of a stream the CLI writes to (process.stdout / process.stderr, or a test's capture). */
export interface OutStream {
  write(chunk: string): boolean;
  /** Present on a real stream; awaited by Emitter.raw when write returned false. */
  once?(event: "drain", cb: () => void): unknown;
  isTTY?: boolean;
  columns?: number;
}

export interface OutputMode {
  /** Results as one JSON document, events as NDJSON, errors as JSON on stderr. */
  json: boolean;
  /** ANSI colours on stdout (never in json mode) and on stderr. */
  color: boolean;
  colorErr: boolean;
  /** The redrawn progress bar on stderr (crawl, resume). */
  progress: boolean;
  quiet: boolean;
  verbose: boolean;
}

export interface OutputModeInput {
  flags: { json: boolean; "no-json": boolean; "no-color": boolean; "no-progress": boolean; quiet: boolean; verbose: boolean };
  stdoutTTY: boolean;
  stderrTTY: boolean;
  env: Readonly<Record<string, string | undefined>>;
}

/**
 * json: `--json`, or stdout is not a terminal and no `--no-json`. Colour: that stream is a terminal, no `--no-color`,
 * NO_COLOR unset or empty (no-color.org), and for stdout not json. Progress bar: stderr is a terminal, no
 * `--no-progress`, no `--quiet`.
 */
export function resolveOutputMode(i: OutputModeInput): OutputMode {
  const json = i.flags.json || (!i.stdoutTTY && !i.flags["no-json"]);
  const colorOk = !i.flags["no-color"] && (i.env.NO_COLOR ?? "") === "";
  return {
    json,
    color: colorOk && i.stdoutTTY && !json,
    colorErr: colorOk && i.stderrTTY,
    progress: i.stderrTTY && !i.flags["no-progress"] && !i.flags.quiet,
    quiet: i.flags.quiet,
    verbose: i.flags.verbose,
  };
}

/** Every command prints through this; never write to process.stdout directly (tests capture the streams). */
export interface Emitter {
  /** The command's result: one JSON document (json mode) or the text `human()` builds (called only in human mode). */
  result(json: unknown, human: () => string): void;
  /** Text on stdout in either mode: help and --version, which are for people and scripts alike. */
  text(s: string): void;
  /** One NDJSON line on stdout, json mode only (crawl and resume events: started, progress, status, log, finished). */
  event(obj: Record<string, unknown>): void;
  /** A line for people on stderr; human mode only, not with --quiet. Not cleaned (callers may colour it): clean any crawled or typed text with safeText first. */
  info(line: string): void;
  /** A warning on stderr in either mode: `warning: …`, or `{"warning":{"message"}}` in json mode. */
  warn(line: string): void;
  /** The error report on stderr: `{"error":{"code","message","hint"}}` in json mode, else `error: …` and a hint line. */
  error(e: CliError): void;
  /** Raw text to stdout (export to `-`), awaiting the stream's drain when it is full. */
  raw(chunk: string): Promise<void>;
  /** Colours for stdout and for stderr (identity when colour is off). */
  ansi: Ansi;
  ansiErr: Ansi;
}

const line = (s: string): string => (s.endsWith("\n") ? s : `${s}\n`);

export function createEmitter(stdout: OutStream, stderr: OutStream, mode: OutputMode): Emitter {
  const ansi = createAnsi(mode.color);
  const ansiErr = createAnsi(mode.colorErr);
  return {
    ansi, ansiErr,
    result(json, human) {
      if (mode.json) stdout.write(`${JSON.stringify(json)}\n`);
      else {
        const text = human();
        if (text !== "") stdout.write(line(text));
      }
    },
    text(s) {
      if (s !== "") stdout.write(line(s));
    },
    event(obj) {
      if (mode.json) stdout.write(`${JSON.stringify(obj)}\n`);
    },
    info(text) {
      if (!mode.json && !mode.quiet) stderr.write(line(text));
    },
    warn(text) {
      if (mode.json) stderr.write(`${JSON.stringify({ warning: { message: text } })}\n`);
      else stderr.write(line(`${ansiErr.yellow("warning:")} ${text}`));
    },
    error(e) {
      if (mode.json) {
        stderr.write(`${JSON.stringify({ error: { code: e.code, message: e.message, ...(e.hint ? { hint: e.hint } : {}) } })}\n`);
        return;
      }
      // Messages quote user input and worker text: cleaned here (json mode needs nothing, JSON.stringify escapes).
      stderr.write(line(`${ansiErr.red("error:")} ${safeText(e.message)}`));
      if (e.hint) stderr.write(line(ansiErr.dim(`hint: ${safeText(e.hint)}`)));
    },
    async raw(chunk) {
      if (stdout.write(chunk) || !stdout.once) return;
      await new Promise<void>((resolve) => { stdout.once?.("drain", resolve); });
    },
  };
}
