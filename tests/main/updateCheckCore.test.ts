import { describe, expect, it } from "vitest";
import { parseLatestRelease, shouldCheck, toUpdateStatus } from "../../electron/features/updateCheckCore";

describe("parseLatestRelease", () => {
  it("rejects non-objects and bad tags", () => {
    for (const x of [null, 5, "x", [], {}, { tag_name: 1 }, { tag_name: "latest" }, { tag_name: "vv1.0.0" }, { tag_name: "1.0.0".repeat(50) }]) {
      expect(parseLatestRelease(x)).toBeNull();
    }
  });
  it("strips one v and keeps prereleases", () => {
    expect(parseLatestRelease({ tag_name: "v1.2.3", name: "Toad 1.2.3" })).toEqual({ version: "1.2.3", name: "Toad 1.2.3" });
    expect(parseLatestRelease({ tag_name: "1.2.3-beta.1" })?.version).toBe("1.2.3-beta.1");
  });
  it("cleans and clips the name, with a fallback", () => {
    expect(parseLatestRelease({ tag_name: "v1.0.0", name: "  a\u0000b\nc  " })?.name).toBe("abc");
    expect(parseLatestRelease({ tag_name: "v1.0.0", name: "x".repeat(1e6) })?.name).toHaveLength(120);
    expect(parseLatestRelease({ tag_name: "v1.0.0", name: 7 })?.name).toBe("Version 1.0.0");
    expect(parseLatestRelease({ tag_name: "v1.0.0", name: "\n" })?.name).toBe("Version 1.0.0");
  });
  it("ignores other fields", () => {
    const r = parseLatestRelease({ tag_name: "v1.0.0", html_url: "https://evil.example" });
    expect(r).toEqual({ version: "1.0.0", name: "Version 1.0.0" });
  });
});

describe("toUpdateStatus", () => {
  const latest = (version: string) => ({ version, name: "n" });
  it("compares versions", () => {
    expect(toUpdateStatus("1.0.0", latest("1.0.1")).state).toBe("available");
    expect(toUpdateStatus("1.0.0", latest("1.0.0")).state).toBe("current");
    expect(toUpdateStatus("1.0.1", latest("1.0.0")).state).toBe("current");
    expect(toUpdateStatus("1.0.0", latest("1.0.0-rc.1")).state).toBe("current");
  });
  it("fails without a release", () => {
    expect(toUpdateStatus("1.0.0", null)).toEqual({ state: "failed", latest: null });
  });
});

describe("shouldCheck", () => {
  it("needs the setting and a packaged or forced run", () => {
    expect(shouldCheck({ enabled: true, isPackaged: true, forced: false })).toBe(true);
    expect(shouldCheck({ enabled: true, isPackaged: false, forced: true })).toBe(true);
    expect(shouldCheck({ enabled: true, isPackaged: false, forced: false })).toBe(false);
    expect(shouldCheck({ enabled: false, isPackaged: true, forced: true })).toBe(false);
  });
});
