// What a person or a program sees while a crawl runs: the NDJSON events (json mode), the progress bar (a terminal), or
// a plain progress line every few seconds (no bar), plus the worker's log lines. Decisions are in crawlRunnerCore.ts.
import type { LogLevel } from "../shared/crawl/protocol";
import { createThrottle, type Throttle } from "../shared/throttle";
import type { CrawlProgress, CrawlStatus } from "../shared/crawl/types";
import type { Context } from "./context";
import {
  JSON_PROGRESS_MS, PLAIN_PROGRESS_MS, headerLine, logEvent, logRoute, plainProgressLine, startedEvent, statusEvent, type StartedInfo,
} from "./crawlRunnerCore";
import { createProgressBar, type ProgressBar } from "./output/progressBar";
import { safeText } from "./output/safeText";
import { progressEvent } from "./output/progressModel";

export interface Reporter {
  started(info: StartedInfo): void;
  progress(p: CrawlProgress): void;
  status(status: CrawlStatus, p: CrawlProgress): void;
  log(level: LogLevel, msg: string): void;
  /** A line for people (human mode, not --quiet), printed above the bar when there is one. */
  notice(line: string): void;
  /** Clears the bar and restores the cursor; safe to call twice. Call it before printing the result. */
  stop(): void;
}

export function createReporter(ctx: Context): Reporter {
  const { mode, out, io } = ctx;
  const bar: ProgressBar | null = mode.progress && !mode.json ? createProgressBar(io.stderr, { ansi: out.ansiErr, now: ctx.now }) : null;
  const plain = !mode.json && bar === null && !mode.quiet;
  const jsonThrottle: Throttle<CrawlProgress> | null = mode.json ? createThrottle((p) => out.event(progressEvent(p)), JSON_PROGRESS_MS) : null;
  let lastPlain = -Infinity;
  // Progress and status that arrive before `started` wait for it, so the event stream always opens with it, and a crawl
  // that never starts prints none of them.
  let open = false;
  const held: (() => void)[] = [];
  const after = (fn: () => void): void => { if (open) fn(); else held.push(fn); };

  const line = (text: string): void => {
    if (mode.quiet) return;
    if (bar !== null) bar.log(text);
    else out.info(text);
  };

  return {
    started(info) {
      out.event(startedEvent(info));
      out.info(headerLine(new URL(info.url).host, info.mode, info.crawlId));
      open = true;
      for (const fn of held.splice(0)) fn();
    },
    progress: (p) => after(() => {
      jsonThrottle?.push(p);
      bar?.update(p);
      if (plain && ctx.now() - lastPlain >= PLAIN_PROGRESS_MS) {
        lastPlain = ctx.now();
        out.info(plainProgressLine(p));
      }
    }),
    status: (status, p) => after(() => {
      if (jsonThrottle) {
        jsonThrottle.push(p);
        jsonThrottle.flush();          // the last progress goes out before the status it led to
        out.event(statusEvent(status));
      }
      bar?.update(p);
      if (plain) out.info(`Status: ${status}`);
    }),
    log(level, msg) {
      // Worker and render host lines can quote a crawled address or a server's error text: never let them drive the terminal.
      const text = safeText(msg);
      switch (logRoute(level, mode)) {
        case "event": out.event(logEvent(level, msg)); break;   // JSON.stringify escapes it
        case "warning":
          if (bar !== null) bar.log(`${out.ansiErr.yellow("warning:")} ${text}`);
          else out.warn(text);
          break;
        case "line": line(text); break;
        case "drop": break;
      }
    },
    notice: line,
    stop() {
      jsonThrottle?.cancel();
      bar?.stop();
    },
  };
}
