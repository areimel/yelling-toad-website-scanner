// The CLI's errors: one table of codes, each with its exit code and a default hint, and the mapping from the plain
// messages the shared cores throw to those codes. Pure; `schema` prints ERROR_CODES and EXIT_CODES as they are here.
import { BIN } from "./bin";
import { brand } from "../shared/brand";
import { MISSING_MESSAGE, NEWER_MESSAGE } from "../electron/features/crawl/crawlReaderCore";
import { ALREADY_RUNNING } from "../electron/features/crawl/crawlManagerCore";
import { NOT_IN_TIME, STOPPED_EARLY } from "../electron/features/crawl/crawlSession";



/**
 * Every error code the CLI reports, with the process exit code and the hint shown when the thrower gives none.
 * Codes are stable: agents match on them. Add a code here (and to EXIT_CODES if it needs a new exit code), never
 * rename one. Exit 130 (paused or interrupted by a signal) is in EXIT_CODES only: it prints no error object.
 */
export const ERROR_CODES = {
  USAGE: { exit: 2, hint: `Run \`${BIN} help\` for the commands and their flags.` },
  NOT_FOUND: { exit: 3, hint: `Run \`${BIN} list\` to see the saved crawls and their ids.` },
  AMBIGUOUS_ID: { exit: 3, hint: "Type more characters of the id, or the whole id." },
  ALREADY_RUNNING: { exit: 4, hint: "Wait for that crawl to end, or pause it (Ctrl+C in its terminal, or Pause in the app)." },
  APP_RUNNING: { exit: 4, hint: `Close the ${brand.name} app, or pass --data-dir to use another data folder.` },
  DATA_DAMAGED: { exit: 5, hint: `Delete the crawl (\`${BIN} delete <id>\`) and run it again.` },
  DATA_NEWER: { exit: 5, hint: `Install a newer version of ${brand.name} and this tool.` },
  DATA_MISSING: { exit: 5, hint: `Remove the record with \`${BIN} delete <id>\`.` },
  NOT_RESUMABLE: { exit: 2, hint: "Start a new crawl instead." },
  CRAWL_FAILED: { exit: 1, hint: "Run it again with --verbose to see the crawl's log." },
  FAIL_ON: { exit: 6, hint: `The crawl finished; run \`${BIN} issues <id>\` to see what was found.` },
  WRITE_FAILED: { exit: 1, hint: "Check that the folder exists and is writable." },
  OUTPUTS_FAILED: { exit: 1, hint: "Check that the data folder is writable, then run `outputs <id> --make` again." },
  PDF_UNAVAILABLE: { exit: 1, hint: "Install Electron or set YELLING_TOAD_ELECTRON; the other outputs were made." },
  NOT_FINISHED: { exit: 2, hint: "Wait for the crawl to end, or resume it, then make the outputs." },
  RENDER_UNAVAILABLE: { exit: 1, hint: "Rendered mode needs the Electron binary: set YELLING_TOAD_ELECTRON, or use --mode raw." },
  INTERNAL: { exit: 1, hint: `This is a bug; please report it at ${brand.links.issues}.` },
} as const satisfies Record<string, { exit: number; hint: string }>;

export type ErrorCode = keyof typeof ERROR_CODES;
/** The exit code of a run ended by a signal (see EXIT_CODES); it has no error code. */
export const INTERRUPTED_EXIT = 130;
export const ERROR_CODE_IDS = Object.keys(ERROR_CODES) as ErrorCode[];

/** Every exit code the CLI uses and what it means. Every `exit` in ERROR_CODES appears here (tests/cli/errors.test.ts). */
export const EXIT_CODES = [
  { exit: 0, meaning: "Success." },
  { exit: 1, meaning: "The crawl failed, rendered mode could not start, a file could not be written, an output (a sitemap or report) could not be made, or an unexpected error." },
  { exit: 2, meaning: "Usage: an unknown command or flag, a bad value, a crawl that cannot be resumed, or outputs asked of a crawl that has not ended." },
  { exit: 3, meaning: "No crawl matches the id, or a prefix matches more than one." },
  { exit: 4, meaning: "Busy: a crawl is already running, or the app is open on the same data folder." },
  { exit: 5, meaning: "Data problem: the crawl file is damaged, missing, or from a newer version." },
  { exit: 6, meaning: "The crawl finished and --fail-on found issues of that severity or worse." },
  { exit: 130, meaning: "Paused or interrupted by a signal (Ctrl+C), or by the reader of the output going away; the crawl can be resumed. No error is printed." },
] as const;

/** An error the CLI reports as `{code, message, hint}`. `hint` defaults to the code's hint in ERROR_CODES. */
export class CliError extends Error {
  readonly code: ErrorCode;
  readonly hint: string | undefined;
  constructor(code: ErrorCode, message: string, hint?: string) {
    super(message);
    this.name = "CliError";
    this.code = code;
    this.hint = hint ?? ERROR_CODES[code].hint;
  }
  get exitCode(): number {
    return ERROR_CODES[this.code].exit;
  }
}

export const exitCodeOf = (code: ErrorCode): number => ERROR_CODES[code].exit;

/** Messages thrown by the shared cores (exact text), and the code each one is. */
const EXACT: ReadonlyMap<string, ErrorCode> = new Map<string, ErrorCode>([
  [MISSING_MESSAGE, "DATA_MISSING"],
  [NEWER_MESSAGE, "DATA_NEWER"],
  ["This crawl's data is damaged", "DATA_DAMAGED"],                 // electron/store/sql/dbOpen.ts, onDamage "throw"
  ["This crawl was saved by a newer version of the app", "DATA_NEWER"], // electron/engine/worker.ts
  [ALREADY_RUNNING, "ALREADY_RUNNING"],
  ["Stop the crawl before deleting it.", "ALREADY_RUNNING"],          // crawlManager.ts deleteCrawl
  ["That crawl no longer exists.", "NOT_FOUND"],                    // crawlManagerCore.ts resumeError
  ["Only a paused or interrupted crawl can be resumed.", "NOT_RESUMABLE"],
  [NOT_IN_TIME, "CRAWL_FAILED"],                                    // crawlSession.ts: no `ready` in time
  [STOPPED_EARLY, "CRAWL_FAILED"],                                  // crawlSession.ts: the worker exited before `ready`
  ["Not found", "NOT_FOUND"],                                       // collectionCore.ts update/remove
  // crawlQuery.ts whereOf, crawlDetail.ts queryLinks, crawlFilesCore.ts crawlFileName: a value the table let through
  ["Invalid view", "USAGE"],
  ["Invalid filter for this view", "USAGE"],
  ["Invalid sort for this view", "USAGE"],
  ["Invalid sort direction", "USAGE"],
  ["Invalid link kind", "USAGE"],
  ["Invalid link direction", "USAGE"],
  ["Invalid crawl id", "USAGE"],
]);

/** Hints for the messages above that are only clear with more to go on (the USAGE ones name the commands that list the valid values). */
const MESSAGE_HINTS: Readonly<Record<string, string>> = {
  [NOT_IN_TIME]: `Try again. If it keeps happening, run it with --verbose, and check that crawlWorker.js sits next to the ${BIN} script.`,
  [STOPPED_EARLY]: `Try again. If it keeps happening, run it with --verbose, and check that crawlWorker.js sits next to the ${BIN} script.`,
  "Invalid filter for this view": `Run \`${BIN} schema\` for each view's filters.`,
  "Invalid sort for this view": `Run \`${BIN} schema\` for each view's columns.`,
};

const WRITE_ERRNOS: ReadonlySet<string> = new Set(["EACCES", "EPERM", "EROFS", "ENOSPC", "EDQUOT", "EISDIR", "ENOTDIR"]);

/**
 * Any thrown value as a CliError: a CliError as is; an Error whose message is a known core message gets that code
 * (and keeps its message); a refused file write (EACCES, ENOSPC, ...) is WRITE_FAILED; the collection's "saved by a newer version" text is DATA_NEWER; anything else is INTERNAL
 * with its message.
 */
export function toCliError(e: unknown): CliError {
  if (e instanceof CliError) return e;
  const message = e instanceof Error ? e.message : String(e);
  const code = EXACT.get(message);
  if (code !== undefined) return new CliError(code, message, MESSAGE_HINTS[message]);
  if (/^These \w+ were saved by a newer version of the app/.test(message)) return new CliError("DATA_NEWER", message);
  // A write the operating system refused (the data folder is read-only, the disk is full): ordinary, not a bug.
  const errno = (e as { code?: unknown } | null)?.code;
  if (typeof errno === "string" && WRITE_ERRNOS.has(errno)) return new CliError("WRITE_FAILED", message);
  return new CliError("INTERNAL", message || "Unexpected error");
}
