import { describe, expect, it } from "vitest";
import { canonicalElsewhere, hasNoindex, indexability, xRobotsTokens, type IndexabilityInput } from "../../electron/engine/indexability";

const base: IndexabilityInput = {
  blocked: false, status: 200, error: null, kind: "html", url: "https://a.test/p",
  canonicals: [], metaRobots: [], xRobots: [],
};
const run = (o: Partial<IndexabilityInput>) => indexability({ ...base, ...o });

describe("xRobotsTokens", () => {
  const h = (...v: string[]): [string, string][] => v.map((x) => ["x-robots-tag", x]);
  it("splits, lowercases and de-duplicates", () => {
    expect(xRobotsTokens(h("NoIndex, NoFollow", "noindex"))).toEqual(["noindex", "nofollow"]);
  });
  it("ignores other headers", () => {
    expect(xRobotsTokens([["x-other", "noindex"]])).toEqual([]);
  });
  it("drops values scoped to another bot, keeps ours", () => {
    expect(xRobotsTokens(h("googlebot: noindex"))).toEqual([]);
    expect(xRobotsTokens(h("YellingToad: noindex, nofollow"))).toEqual(["noindex", "nofollow"]);
  });
  it("keeps unscoped directives that have a colon value", () => {
    expect(xRobotsTokens(h("unavailable_after: 25 Jun 2030 15:00:00 PST"))).toEqual(["unavailable_after: 25 jun 2030 15:00:00 pst"]);
  });
  it("returns nothing for no headers", () => {
    expect(xRobotsTokens([])).toEqual([]);
  });
});

describe("hasNoindex and canonicalElsewhere", () => {
  it("sees noindex and none in either list", () => {
    expect(hasNoindex(["noindex"], [])).toBe(true);
    expect(hasNoindex([], ["none"])).toBe(true);
    expect(hasNoindex(["nofollow"], ["index"])).toBe(false);
  });
  it("compares canonicals after normalising", () => {
    expect(canonicalElsewhere("https://a.test/p", ["https://A.test:443/p#x"])).toBeNull();
    expect(canonicalElsewhere("https://a.test/p", ["https://a.test/q"])).toBe("https://a.test/q");
    expect(canonicalElsewhere("https://a.test/p", ["https://a.test/q", "https://a.test/r"])).toBeNull();
    expect(canonicalElsewhere("https://a.test/p", ["https://a.test/q", "https://a.test/q"])).toBe("https://a.test/q");
  });
});

describe("indexability", () => {
  it.each([
    ["ok", {}, true, "ok"],
    ["blocked", { blocked: true }, false, "blocked_robots"],
    ["error", { error: "dns", status: null }, false, "no_response"],
    ["null status", { status: null }, false, "no_response"],
    ["301", { status: 301 }, false, "redirect"],
    ["399", { status: 399 }, false, "redirect"],
    ["404", { status: 404 }, false, "client_error"],
    ["499", { status: 499 }, false, "client_error"],
    ["500", { status: 500 }, false, "server_error"],
    ["image", { kind: "image" }, false, "non_html"],
    ["meta noindex", { metaRobots: ["noindex"] }, false, "noindex"],
    ["x none", { xRobots: ["none"] }, false, "noindex"],
    ["other canonical", { canonicals: ["https://a.test/other"] }, false, "canonicalised"],
    ["self canonical", { canonicals: ["https://a.test/p"] }, true, "ok"],
    ["two canonicals", { canonicals: ["https://a.test/x", "https://a.test/y"] }, true, "ok"],
    ["nofollow only", { metaRobots: ["nofollow"] }, true, "ok"],
  ] as const)("%s", (_n, over, indexable, reason) => {
    expect(run(over as Partial<IndexabilityInput>)).toEqual({ indexable, indexReason: reason });
  });

  it("applies the precedence order", () => {
    const all = { blocked: true, status: 500, error: "x", kind: "image" as const, metaRobots: ["noindex"], canonicals: ["https://a.test/o"] };
    expect(run(all).indexReason).toBe("blocked_robots");
    expect(run({ ...all, blocked: false }).indexReason).toBe("no_response");
    expect(run({ ...all, blocked: false, error: null }).indexReason).toBe("server_error");
    expect(run({ ...all, blocked: false, error: null, status: 200 }).indexReason).toBe("non_html");
    expect(run({ ...all, blocked: false, error: null, status: 200, kind: "html" }).indexReason).toBe("noindex");
    expect(run({ canonicals: all.canonicals, metaRobots: [] }).indexReason).toBe("canonicalised");
  });
});
