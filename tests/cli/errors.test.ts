import { describe, expect, it } from "vitest";
import { NOT_IN_TIME, STOPPED_EARLY } from "../../electron/features/crawl/crawlSession";
import { CliError, ERROR_CODES, ERROR_CODE_IDS, EXIT_CODES, INTERRUPTED_EXIT, toCliError } from "../../cli/errors";
import { MISSING_MESSAGE, NEWER_MESSAGE } from "../../electron/features/crawl/crawlReaderCore";
import { ALREADY_RUNNING, resumeError } from "../../electron/features/crawl/crawlManagerCore";

describe("error codes", () => {
  it("map to the design's exit codes", () => {
    const exits = Object.fromEntries(ERROR_CODE_IDS.map((c) => [c, ERROR_CODES[c].exit]));
    expect(exits).toEqual({
      USAGE: 2, NOT_FOUND: 3, AMBIGUOUS_ID: 3, ALREADY_RUNNING: 4, APP_RUNNING: 4, DATA_DAMAGED: 5, DATA_NEWER: 5,
      DATA_MISSING: 5, NOT_RESUMABLE: 2, CRAWL_FAILED: 1, FAIL_ON: 6,
      WRITE_FAILED: 1, OUTPUTS_FAILED: 1, PDF_UNAVAILABLE: 1, NOT_FINISHED: 2, RENDER_UNAVAILABLE: 1, INTERNAL: 1,
    });
  });

  it("every exit code used is documented, and every documented one but 0 is used", () => {
    const documented = EXIT_CODES.map((e) => e.exit);
    const used = new Set<number>([...ERROR_CODE_IDS.map((c) => ERROR_CODES[c].exit), INTERRUPTED_EXIT]);   // 130 has no error code
    for (const x of used) expect(documented).toContain(x);
    for (const x of documented) if (x !== 0) expect(used.has(x)).toBe(true);
  });

  it("has no code for NO_DISPLAY or INTERRUPTED (130 is an exit code only), and no hint repeats the usual message", () => {
    expect(ERROR_CODE_IDS).not.toContain("NO_DISPLAY");
    expect(ERROR_CODE_IDS).not.toContain("INTERRUPTED");
    expect(EXIT_CODES.map((e) => e.exit)).toContain(INTERRUPTED_EXIT);
    expect(ERROR_CODES.NOT_RESUMABLE.hint).toBe("Start a new crawl instead.");
    // The shared cores' own messages end in advice; the hint must not say the same thing again.
    expect(MISSING_MESSAGE).toContain("Delete the crawl and run it again");
    expect(ERROR_CODES.DATA_MISSING.hint).not.toMatch(/run it again/);
    const message = "Only a paused or interrupted crawl can be resumed.";
    expect(ERROR_CODES.NOT_RESUMABLE.hint).not.toContain("resumed");
    expect(message).not.toContain("new crawl");
  });

  it("a refused file write is WRITE_FAILED with the writable-folder hint, not INTERNAL", () => {
    for (const errno of ["EACCES", "ENOSPC", "EROFS"]) {
      const e = toCliError(Object.assign(new Error(`${errno}: nope`), { code: errno }));
      expect(e.code).toBe("WRITE_FAILED");
      expect(e.hint).toContain("writable");
      expect(e.exitCode).toBe(1);
    }
    expect(toCliError(Object.assign(new Error("x"), { code: "ECONNRESET" })).code).toBe("INTERNAL");
  });

  it("CliError carries the code, the exit code and the default hint", () => {
    const e = new CliError("NOT_FOUND", "nope");
    expect(e).toBeInstanceOf(Error);
    expect(e.exitCode).toBe(3);
    expect(e.hint).toBe(ERROR_CODES.NOT_FOUND.hint);
    expect(new CliError("USAGE", "x", "custom").hint).toBe("custom");
  });
});

describe("toCliError", () => {
  const code = (e: unknown): string => toCliError(e).code;

  it("maps the shared cores' messages", () => {
    expect(code(new Error(MISSING_MESSAGE))).toBe("DATA_MISSING");
    expect(code(new Error(NEWER_MESSAGE))).toBe("DATA_NEWER");
    expect(code(new Error("This crawl's data is damaged"))).toBe("DATA_DAMAGED");
    expect(code(new Error(ALREADY_RUNNING))).toBe("ALREADY_RUNNING");
    expect(code(new Error("These crawls were saved by a newer version of the app. Update the app to open them."))).toBe("DATA_NEWER");
    expect(code(new Error("Not found"))).toBe("NOT_FOUND");
    expect(code(new Error(resumeError("done", true) ?? ""))).toBe("NOT_RESUMABLE");
    expect(code(new Error(resumeError("paused", false) ?? ""))).toBe("DATA_MISSING");
    for (const m of ["Invalid view", "Invalid filter for this view", "Invalid sort for this view", "Invalid sort direction", "Invalid link kind"]) {
      expect(code(new Error(m)), m).toBe("USAGE");
    }
  });

  it("a session that did not start is CRAWL_FAILED with a hint, not INTERNAL", () => {
    for (const m of [NOT_IN_TIME, STOPPED_EARLY]) {
      const e = toCliError(new Error(m));
      expect(e).toMatchObject({ code: "CRAWL_FAILED", message: m });
      expect(e.hint).toMatch(/--verbose/);
      expect(e.hint).not.toMatch(/bug/);
    }
  });

  it("keeps a CliError and the message; anything else is INTERNAL", () => {
    const e = new CliError("FAIL_ON", "found");
    expect(toCliError(e)).toBe(e);
    expect(toCliError(new Error(MISSING_MESSAGE)).message).toBe(MISSING_MESSAGE);
    expect(toCliError(new Error("boom"))).toMatchObject({ code: "INTERNAL", message: "boom" });
    expect(toCliError("text")).toMatchObject({ code: "INTERNAL", message: "text" });
  });
});
