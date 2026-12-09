// The `yelling-toad` entry (dist-electron/cli.js, run by plain Node). Side effects live here only.
import "./silenceWarnings";   // first: before anything loads node:sqlite
import { processIo, run } from "./run";

// A reader that goes away (`yelling-toad schema | head`) is not an error: stop quietly with the code so far.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (e: NodeJS.ErrnoException) => {
    if (e.code === "EPIPE") process.exit(typeof process.exitCode === "number" ? process.exitCode : 0);
    throw e;
  });
}

// process.exitCode rather than process.exit(): stdout still flushes when piped.
run(process.argv.slice(2), processIo()).then(
  (code) => { process.exitCode = code; },
  (e: unknown) => {
    process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  },
);
