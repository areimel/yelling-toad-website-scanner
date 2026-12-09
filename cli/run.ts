// One CLI invocation, with no side effects of its own: parse, build the context, dispatch, report errors. Returns the
// exit code. cli/main.ts calls it with the real process; tests call it with captured streams.
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";
import { parseCli } from "./args";
import { dispatch } from "./commands";
import { createContext, type CliIo } from "./context";
import { CliError, toCliError } from "./errors";
import { guardStream } from "./pipeGuard";
import { createEmitter, resolveOutputMode } from "./output/emit";
import { safeText } from "./output/safeText";
import { CLI_VERSION } from "./version";

/**
 * The real process as a CliIo. Creates nothing until used (the prompt opens readline only when asked). `onPipeClosed` runs
 * when stdout or stderr loses its reader (EPIPE); both streams then drop what is written to them.
 */
export function processIo(onPipeClosed: () => void = () => {}): CliIo {
  return {
    stdout: guardStream(process.stdout, onPipeClosed),
    stderr: guardStream(process.stderr, onPipeClosed),
    stdin: process.stdin,
    env: process.env,
    platform: process.platform,
    home: homedir(),
    cwd: process.cwd(),
    async prompt(question) {
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      try { return await rl.question(question); } finally { rl.close(); }
    },
  };
}

/** An emitter for errors raised before the flags are known: honours --json / --no-json / --no-color if present. */
function earlyEmitter(argv: readonly string[], io: CliIo) {
  const has = (f: string): boolean => argv.includes(f);
  const mode = resolveOutputMode({
    flags: { json: has("--json"), "no-json": has("--no-json"), "no-color": has("--no-color"), "no-progress": true, quiet: false, verbose: false },
    stdoutTTY: io.stdout.isTTY === true, stderrTTY: io.stderr.isTTY === true, env: io.env,
  });
  return createEmitter(io.stdout, io.stderr, mode);
}

/** Runs `argv` (no node or script path) and resolves with the exit code. Never throws, never exits the process. */
export async function run(argv: readonly string[], io: CliIo): Promise<number> {
  let parsed;
  try {
    parsed = parseCli(argv);
  } catch (e) {
    const err = toCliError(e);
    earlyEmitter(argv, io).error(err);
    return err.exitCode;
  }
  const ctx = createContext(parsed.global, io);
  if (parsed.global.version) {
    // An explicit --json asks for JSON; JSON only because stdout is piped keeps the bare version.
    if (ctx.flags.json) ctx.out.result({ version: CLI_VERSION }, () => "");
    else ctx.out.text(CLI_VERSION);
    return 0;
  }
  try {
    return await dispatch(ctx, parsed.command);
  } catch (e) {
    const err = toCliError(e);
    if (err.code === "INTERNAL" && !(e instanceof CliError) && ctx.mode.verbose && e instanceof Error && e.stack) {
      ctx.out.warn(e.stack.split("\n").map(safeText).join("\n"));
    }
    ctx.out.error(err);
    return err.exitCode;
  }
}
