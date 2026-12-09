import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quarantineJsonIn, readJsonFileIn, removeJsonIn, writeJsonIn } from "../../electron/store/jsonStoreCore";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "yt-json-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("jsonStoreCore", () => {
  it("reports a missing file", () => {
    expect(readJsonFileIn(dir, "a.json")).toEqual({ status: "missing" });
  });

  it("reads a valid file", () => {
    writeFileSync(join(dir, "a.json"), '{"x":1}');
    expect(readJsonFileIn(dir, "a.json")).toEqual({ status: "ok", value: { x: 1 } });
  });

  it("reports an unreadable file", () => {
    writeFileSync(join(dir, "a.json"), "{nope");
    expect(readJsonFileIn(dir, "a.json").status).toBe("unreadable");
  });

  it("writes atomically and leaves no temp file", () => {
    expect(writeJsonIn(dir, "a.json", { y: 2 })).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, "a.json"), "utf8"))).toEqual({ y: 2 });
    expect(readdirSync(dir)).toEqual(["a.json"]);
  });

  it("returns false and warns when the directory is missing", () => {
    const warn = vi.fn();
    expect(writeJsonIn(join(dir, "gone"), "a.json", {}, warn)).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it("refuses invalid names", () => {
    for (const name of ["../a.json", "A.json", "a.txt", "a/b.json", ""]) {
      expect(readJsonFileIn(dir, name).status).toBe("unreadable"); // as before: the name check sits inside the read's try
      expect(() => writeJsonIn(dir, name, {})).toThrow(/Bad store name/);
      expect(() => removeJsonIn(dir, name)).toThrow(/Bad store name/);
      expect(() => quarantineJsonIn(dir, name)).toThrow(/Bad store name/);
    }
  });

  it("quarantines by renaming", () => {
    writeFileSync(join(dir, "a.json"), "{bad");
    const to = quarantineJsonIn(dir, "a.json", 123);
    expect(to).toBe(join(dir, "a.json.unreadable-123"));
    expect(existsSync(join(dir, "a.json"))).toBe(false);
    expect(readFileSync(to, "utf8")).toBe("{bad");
  });

  it("removes a file and tolerates a missing one", () => {
    writeFileSync(join(dir, "a.json"), "{}");
    removeJsonIn(dir, "a.json");
    expect(existsSync(join(dir, "a.json"))).toBe(false);
    expect(() => removeJsonIn(dir, "a.json")).not.toThrow();
  });
});
