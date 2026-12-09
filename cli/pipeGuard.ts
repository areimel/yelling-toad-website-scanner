// A stream whose reader may go away (`yelling-toad crawl ... | head -1`). Once the pipe breaks (EPIPE) the guard stops
// writing to it: later writes are accepted and dropped, and anything waiting for a drain is released, so no code path
// hangs or throws on a closed pipe. `onBroken` runs once per stream, on the first EPIPE. Pure apart from the stream it wraps.
import type { OutStream } from "./output/emit";

/** The part of a Node stream the guard uses (process.stdout / process.stderr, or a test's EventEmitter). */
export interface GuardableStream {
  write(chunk: string): boolean;
  on(event: "error", cb: (e: NodeJS.ErrnoException) => void): unknown;
  once(event: "drain", cb: () => void): unknown;
  readonly isTTY?: boolean;
  readonly columns?: number;
}

const BROKEN_CODES = new Set(["EPIPE", "ERR_STREAM_DESTROYED", "ERR_STREAM_WRITE_AFTER_END"]);

/** `stream` as an OutStream that survives a closed reader. Any other stream error is thrown, as before. */
export function guardStream(stream: GuardableStream, onBroken: () => void): OutStream {
  let broken = false;
  const waiting: (() => void)[] = [];
  stream.on("error", (e) => {
    if (!BROKEN_CODES.has(e.code ?? "")) throw e;
    if (broken) return;
    broken = true;
    for (const cb of waiting.splice(0)) cb();
    onBroken();
  });
  return {
    write: (chunk) => (broken ? true : stream.write(chunk)),
    once(_event, cb) {
      if (broken) cb();
      else {
        waiting.push(cb);
        stream.once("drain", () => {
          const i = waiting.indexOf(cb);
          if (i >= 0) { waiting.splice(i, 1); cb(); }
        });
      }
      return undefined;
    },
    get isTTY() { return stream.isTTY; },
    get columns() { return stream.columns; },
  };
}
