// What every command gets: the data folder, the output mode and emitter, the crawl records and the process's
// streams and environment. Built once per run by run.ts; tests build it with captured streams.
import { safeText } from "./output/safeText";
import type { GlobalFlagValues } from "./commandTable";
import { DATA_DIR_ENV, resolveDataDir } from "./dataDir";
import { createEmitter, resolveOutputMode, type Emitter, type OutputMode, type OutStream } from "./output/emit";
import { createRecords, type Records } from "./records";

/** The outside world, injectable. run.ts passes the real process; tests pass captures and a temp data folder. */
export interface CliIo {
  stdout: OutStream;
  stderr: OutStream;
  /** For `delete`'s confirmation: a terminal may be asked, anything else needs --yes. */
  stdin: { isTTY?: boolean };
  /** Asks one question on the terminal (stderr) and resolves with the line typed. Only call it when stdin.isTTY. */
  prompt(question: string): Promise<string>;
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  home: string;
  cwd: string;
  now?: () => number;
}

export interface Context {
  /** Absolute path of the data folder (may not exist yet: read commands must not create it). */
  dataDir: string;
  mode: OutputMode;
  /** The global flags as parsed (`ctx.flags.verbose`, `ctx.flags["data-dir"]`). */
  flags: GlobalFlagValues;
  out: Emitter;
  /** crawls.json, re-read on every call. */
  records: Records;
  io: CliIo;
  now(): number;
}

export function createContext(flags: GlobalFlagValues, io: CliIo): Context {
  const mode = resolveOutputMode({ flags, stdoutTTY: io.stdout.isTTY === true, stderrTTY: io.stderr.isTTY === true, env: io.env });
  const out = createEmitter(io.stdout, io.stderr, mode);
  const now = io.now ?? Date.now;
  const dataDir = resolveDataDir({
    flag: flags["data-dir"], env: io.env[DATA_DIR_ENV], platform: io.platform, home: io.home,
    xdgConfigHome: io.env.XDG_CONFIG_HOME, appData: io.env.APPDATA, cwd: io.cwd,
  });
  const records = createRecords(dataDir, { now, warn: (m) => out.warn(safeText(m)) });
  return { dataDir, mode, flags, out, records, io, now };
}
