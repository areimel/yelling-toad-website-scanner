import { describe, expect, it } from "vitest";
import { CliError } from "../../cli/errors";
import { createEmitter, resolveOutputMode, type OutputModeInput } from "../../cli/output/emit";
import { capture } from "./cliIo";

const flags = { json: false, "no-json": false, "no-color": false, "no-progress": false, quiet: false, verbose: false };
const mode = (o: Partial<OutputModeInput> & { f?: Partial<typeof flags> } = {}) =>
  resolveOutputMode({ flags: { ...flags, ...o.f }, stdoutTTY: o.stdoutTTY ?? true, stderrTTY: o.stderrTTY ?? true, env: o.env ?? {} });

describe("resolveOutputMode", () => {
  it("json with --json, or when stdout is not a terminal unless --no-json", () => {
    expect(mode().json).toBe(false);
    expect(mode({ f: { json: true } }).json).toBe(true);
    expect(mode({ stdoutTTY: false }).json).toBe(true);
    expect(mode({ stdoutTTY: false, f: { "no-json": true } }).json).toBe(false);
  });

  it("colour per stream: a terminal, no --no-color, no NO_COLOR, and never on JSON stdout", () => {
    expect(mode()).toMatchObject({ color: true, colorErr: true });
    expect(mode({ f: { "no-color": true } })).toMatchObject({ color: false, colorErr: false });
    expect(mode({ env: { NO_COLOR: "1" } })).toMatchObject({ color: false, colorErr: false });
    expect(mode({ env: { NO_COLOR: "" } }).color).toBe(true);
    expect(mode({ stdoutTTY: false })).toMatchObject({ color: false, colorErr: true });
    expect(mode({ f: { json: true } }).color).toBe(false);
  });

  it("progress bar: stderr a terminal, no --no-progress, no --quiet", () => {
    expect(mode().progress).toBe(true);
    expect(mode({ stdoutTTY: false }).progress).toBe(true);     // JSON on stdout, bar on the terminal's stderr
    expect(mode({ stderrTTY: false }).progress).toBe(false);
    expect(mode({ f: { "no-progress": true } }).progress).toBe(false);
    expect(mode({ f: { quiet: true } }).progress).toBe(false);
  });
});

describe("emitter", () => {
  const make = (json: boolean, quiet = false) => {
    const out = capture();
    const err = capture();
    const m = { json, color: false, colorErr: false, progress: false, quiet, verbose: false };
    return { e: createEmitter(out, err, m), out, err };
  };

  it("json mode: one document, NDJSON events, JSON errors and warnings on stderr, no info", () => {
    const { e, out, err } = make(true);
    e.result({ a: 1 }, () => { throw new Error("human() must not run in json mode"); });
    e.event({ event: "progress", n: 2 });
    e.info("for people");
    e.warn("careful");
    e.error(new CliError("NOT_FOUND", "no such crawl"));
    expect(out.text.trimEnd().split("\n").map((l) => JSON.parse(l))).toEqual([{ a: 1 }, { event: "progress", n: 2 }]);
    const errLines = err.text.trimEnd().split("\n").map((l) => JSON.parse(l));
    expect(errLines[0]).toEqual({ warning: { message: "careful" } });
    expect(errLines[1].error).toMatchObject({ code: "NOT_FOUND", message: "no such crawl" });
    expect(typeof errLines[1].error.hint).toBe("string");
  });

  it("human mode: text result, no events, info and errors on stderr, --quiet drops info", () => {
    const { e, out, err } = make(false);
    e.result({ a: 1 }, () => "hello");
    e.event({ event: "progress" });
    e.info("note");
    e.error(new CliError("USAGE", "bad", "try this"));
    expect(out.text).toBe("hello\n");
    expect(err.text).toBe("note\nerror: bad\nhint: try this\n");
    const q = make(false, true);
    q.e.info("note");
    expect(q.err.text).toBe("");
  });

  it("human errors clean the message and the hint; json errors keep them whole (JSON.stringify escapes)", () => {
    const evil = new CliError("USAGE", "No URL 'a\u001b[31mb\u001b]0;x\u0007' here", "try\u001b[2Jthis\nnow");
    const h = make(false);
    h.e.error(evil);
    expect(h.err.text).not.toMatch(/[\u0000-\u0008\u000b-\u001f]/);
    expect(h.err.text).toContain("No URL 'a [31mb ]0;x ' here");
    const j = make(true);
    j.e.error(evil);
    expect(JSON.parse(j.err.text).error.message).toBe("No URL 'a\u001b[31mb\u001b]0;x\u0007' here");
  });

  it("text() prints in both modes", () => {
    for (const json of [true, false]) {
      const { e, out } = make(json);
      e.text("0.1.0");
      expect(out.text).toBe("0.1.0\n");
    }
  });
});
