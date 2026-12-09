import type { CrawlProgress } from "../../shared/crawl/types";
import type { Ansi } from "./ansi";
import { progressLine } from "./progressModel";

export interface ProgressStream { write(s: string): unknown; isTTY?: boolean; columns?: number }
export interface ProgressBar { update(p: CrawlProgress): void; log(line: string): void; stop(): void }

const CLEAR = "\r\x1b[2K";
const HIDE = "\x1b[?25l";
const SHOW = "\x1b[?25h";

/** Redraws one line in place on a terminal; writes nothing from update() elsewhere. */
export function createProgressBar(
  stream: ProgressStream,
  o: { ansi: Ansi; minIntervalMs?: number; now?: () => number },
): ProgressBar {
  const minInterval = o.minIntervalMs ?? 100;
  const now = o.now ?? Date.now;
  const tty = stream.isTTY === true;
  let last: CrawlProgress | null = null;
  let lastStatus: string | null = null;
  let lastDraw = -Infinity;
  let drawn = false;
  let hidden = false;
  let stopped = false;

  function draw(): void {
    if (!last) return;
    if (!hidden) { stream.write(HIDE); hidden = true; }
    // One column short so a full line never wraps.
    const width = Math.max(1, (stream.columns || 80) - 1);
    stream.write(CLEAR + progressLine(last, width, o.ansi));
    drawn = true;
    lastDraw = now();
  }

  return {
    update(p) {
      if (!tty || stopped) return;
      const statusChanged = lastStatus !== null && p.status !== lastStatus;
      last = p;
      lastStatus = p.status;
      if (statusChanged || now() - lastDraw >= minInterval) draw();
    },
    log(line) {
      if (!tty || stopped || !drawn) {
        stream.write(`${line}\n`);
        return;
      }
      stream.write(`${CLEAR}${line}\n`);
      draw();
    },
    stop() {
      if (stopped) return;
      stopped = true;
      if (!tty) return;
      const tail = (drawn ? CLEAR : "") + (hidden ? SHOW : "");
      if (tail) stream.write(tail);
    },
  };
}
