import { describe, expect, it } from "vitest";
import { createAnsi } from "../../cli/output/ansi";
import { createProgressBar } from "../../cli/output/progressBar";
import type { CrawlProgress } from "../../shared/crawl/types";

const ansi = createAnsi(false);

function prog(over: Partial<CrawlProgress> = {}): CrawlProgress {
  return { crawlId: "abc", status: "running", crawled: 10, queued: 5, discovered: 15, errors: 0, issues: 0, elapsedMs: 1000, perSecond: 5, epoch: 1, ...over };
}

function setup(isTTY = true) {
  const out: string[] = [];
  let t = 1000;
  const stream = { isTTY, columns: 80, write: (s: string) => { out.push(s); } };
  const bar = createProgressBar(stream, { ansi, now: () => t });
  return { out, bar, tick: (ms: number) => { t += ms; }, text: () => out.join("") };
}

const draws = (out: string[]) => out.filter((s) => s.startsWith("\r\x1b[2K") && s.includes("URLs")).length;

describe("createProgressBar", () => {
  it("redraws in place and hides the cursor once", () => {
    const { out, bar } = setup();
    bar.update(prog());
    expect(out[0]).toBe("\x1b[?25l");
    expect(out[1].startsWith("\r\x1b[2K[")).toBe(true);
  });

  it("throttles draws by the interval", () => {
    const { out, bar, tick } = setup();
    bar.update(prog());
    tick(50);
    bar.update(prog({ crawled: 11 }));
    expect(draws(out)).toBe(1);
    tick(60);
    bar.update(prog({ crawled: 12 }));
    expect(draws(out)).toBe(2);
  });

  it("draws a status change at once", () => {
    const { out, bar, tick } = setup();
    bar.update(prog());
    tick(1);
    bar.update(prog({ status: "analysing" }));
    expect(draws(out)).toBe(2);
    expect(out.join("")).toContain("Analysing");
  });

  it("log clears the bar, writes the line, and redraws the bar", () => {
    const { out, bar } = setup();
    bar.update(prog());
    out.length = 0;
    bar.log("warning: robots");
    const text = out.join("");
    expect(text.startsWith("\r\x1b[2Kwarning: robots\n")).toBe(true);
    expect(text).toContain("\r\x1b[2K[");
  });

  it("stop clears the line, restores the cursor, and is idempotent", () => {
    const { out, bar, tick } = setup();
    bar.update(prog());
    out.length = 0;
    bar.stop();
    expect(out.join("")).toBe("\r\x1b[2K\x1b[?25h");
    bar.stop();
    tick(1000);
    bar.update(prog({ crawled: 14 }));
    expect(out.join("")).toBe("\r\x1b[2K\x1b[?25h");
  });

  it("stop before any draw writes nothing", () => {
    const { out, bar } = setup();
    bar.stop();
    expect(out).toEqual([]);
  });

  it("writes nothing on update when not a TTY, and log just writes the line", () => {
    const { out, bar } = setup(false);
    bar.update(prog());
    bar.stop();
    expect(out).toEqual([]);
    const s2 = setup(false);
    s2.bar.log("hello");
    expect(s2.out).toEqual(["hello\n"]);
  });

  it("reads columns on each draw", () => {
    const out: string[] = [];
    let t = 0;
    const stream = { isTTY: true, columns: 120, write: (s: string) => { out.push(s); } };
    const bar = createProgressBar(stream, { ansi, now: () => t });
    bar.update(prog());
    stream.columns = 30;
    t += 500;
    bar.update(prog());
    const last = out[out.length - 1].replace("\r\x1b[2K", "");
    expect(last.length).toBeLessThanOrEqual(29);
  });
});
