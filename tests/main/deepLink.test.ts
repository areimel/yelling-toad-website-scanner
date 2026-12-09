import { describe, expect, it } from "vitest";
import { argvLink, parseDeepLink } from "../../electron/features/deepLinkParse";

const ID = "0123456789abcdef";

describe("parseDeepLink", () => {
  it("parses the three forms", () => {
    expect(parseDeepLink("yelling-toad://home")).toEqual({ view: "home" });
    expect(parseDeepLink("yelling-toad://settings")).toEqual({ view: "settings" });
    expect(parseDeepLink("yelling-toad://open/notes")).toEqual({ view: "app", appId: "notes" });
    expect(parseDeepLink(`yelling-toad://open/notes/${ID}`)).toEqual({ view: "app", appId: "notes", recordId: ID });
  });
  it("accepts a trailing slash and any scheme case", () => {
    expect(parseDeepLink("YELLING-TOAD://open/tasks/")).toEqual({ view: "app", appId: "tasks" });
    expect(parseDeepLink("yelling-toad://home/")).toEqual({ view: "home" });
  });
  it("rejects other schemes and unknown hosts", () => {
    for (const u of ["https://open/notes", "other://open/notes", "yelling-toad://delete/notes", "yelling-toad://", "yelling-toad:open/notes", "", "notes"]) {
      expect(parseDeepLink(u)).toBeNull();
    }
  });
  it("rejects bad app ids and record ids", () => {
    for (const u of [
      "yelling-toad://open/", "yelling-toad://open/Notes", "yelling-toad://open/1notes", "yelling-toad://open/no_tes",
      `yelling-toad://open/${"a".repeat(33)}`, "yelling-toad://open/notes/xyz", `yelling-toad://open/notes/${ID}0`,
      "yelling-toad://open/%6eotes", "yelling-toad://open/../etc",
    ]) expect(parseDeepLink(u)).toBeNull();
  });
  it("rejects extra segments, queries, fragments and long input", () => {
    for (const u of [
      `yelling-toad://open/notes/${ID}/more`, "yelling-toad://home/x", "yelling-toad://settings/x",
      "yelling-toad://open/notes?x=1", "yelling-toad://open/notes#top", `yelling-toad://open/${"a".repeat(300)}`,
      "yelling-toad://open/notes ", "yelling-toad://open/no tes",
    ]) expect(parseDeepLink(u)).toBeNull();
  });
  it("never throws on non-strings", () => {
    expect(parseDeepLink(undefined as unknown as string)).toBeNull();
    expect(parseDeepLink(42 as unknown as string)).toBeNull();
  });
});

describe("argvLink", () => {
  it("finds the first deep link, skipping flags and the executable", () => {
    expect(argvLink(["/usr/bin/app", "--no-sandbox", "yelling-toad://open/crawl", "yelling-toad://home"])).toEqual({ view: "app", appId: "crawl" });
  });
  it("ignores other arguments, including files and URLs of other schemes", () => {
    expect(argvLink(["electron", ".", "/tmp/a.md", "app.sh", "yelling-toad://bad", "https://a.example/b"])).toBeNull();
  });
  it("stops at a -- separator", () => {
    expect(argvLink(["app", "--", "yelling-toad://home"])).toBeNull();
  });
});
