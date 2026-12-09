// The `yelling-toad` entry (dist-electron/cli.js, run by plain Node). Side effects live here only.
import "./silenceWarnings";   // first: before anything loads node:sqlite
import { processIo, run } from "./run";

// A reader that goes away (`yelling-toad schema | head`) is not an error. The streams stop writing (cli/pipeGuard.ts).
// If a crawl is running it must still end cleanly, so the pipe closing is treated as the first SIGTERM: the crawl
// pauses, the lock is released, the record reads `paused`, and the exit code is 130. With nothing listening for the
// signal (a command that was only printing) the process stops quietly with the code so far.
let pipeClosed = false;
const onPipeClosed = (): void => {
  if (pipeClosed) return;
  pipeClosed = true;
  if (!process.emit("SIGTERM", "SIGTERM")) process.exit(typeof process.exitCode === "number" ? process.exitCode : 0);
};

// process.exitCode rather than process.exit(): stdout still flushes when piped.
run(process.argv.slice(2), processIo(onPipeClosed)).then(
  (code) => { process.exitCode = code; },
  (e: unknown) => {
    try { process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`); } catch { /* stderr is gone too */ }
    process.exitCode = 1;
  },
);
