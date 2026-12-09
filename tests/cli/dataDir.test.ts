import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crawlPathOf, crawlsDirOf, resolveDataDir } from "../../cli/dataDir";
import { tempDir } from "./cliIo";

const home = "/home/u";

describe("resolveDataDir", () => {
  it("prefers --data-dir, then YELLING_TOAD_DATA_DIR, resolving relative paths against cwd", () => {
    expect(resolveDataDir({ flag: "/a", env: "/b", platform: "linux", home })).toBe("/a");
    expect(resolveDataDir({ env: "/b", platform: "linux", home })).toBe("/b");
    expect(resolveDataDir({ flag: "rel", platform: "linux", home, cwd: "/work" })).toBe("/work/rel");
    expect(resolveDataDir({ flag: "  ", env: "/b", platform: "linux", home })).toBe("/b");
  });

  it("uses Electron's userData for the product name on each platform", () => {
    expect(resolveDataDir({ platform: "linux", home })).toBe("/home/u/.config/Yelling Toad");
    expect(resolveDataDir({ platform: "linux", home, xdgConfigHome: "/xdg" })).toBe("/xdg/Yelling Toad");
    expect(resolveDataDir({ platform: "linux", home, xdgConfigHome: "relative" })).toBe("/home/u/.config/Yelling Toad");
    expect(resolveDataDir({ platform: "darwin", home })).toBe("/home/u/Library/Application Support/Yelling Toad");
    expect(resolveDataDir({ platform: "win32", home, appData: "C:/Users/u/AppData/Roaming" })).toBe(join("C:/Users/u/AppData/Roaming", "Yelling Toad"));
    expect(resolveDataDir({ platform: "win32", home })).toBe(join(home, "AppData", "Roaming", "Yelling Toad"));
    expect(resolveDataDir({ platform: "freebsd", home })).toBe("/home/u/.config/Yelling Toad");
  });
});

describe("crawl paths", () => {
  it("crawlPathOf creates nothing; crawlsDirOf creates the folder owner-only", () => {
    const dir = tempDir();
    const id = "0123456789abcdef";
    expect(crawlPathOf(dir, id)).toBe(join(dir, "crawls", `${id}.db`));
    expect(existsSync(join(dir, "crawls"))).toBe(false);
    const crawls = crawlsDirOf(dir);
    expect(statSync(crawls).mode & 0o777).toBe(0o700);
    expect(() => crawlPathOf(dir, "../evil")).toThrow("Invalid crawl id");
  });
});
