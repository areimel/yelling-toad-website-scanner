import { describe, expect, it } from "vitest";
import { outputsArgs as a } from "../../electron/ipc/outputsArgs";
import { IPC } from "../../shared/ipc";

const ID = "0123456789abcdef";
const spec = { reportMd: true, reportPdf: false, sitemap: { formats: ["xml", "md"], all: false } };

describe("outputs:* argument checks", () => {
  it("takes (crawlId, outputId) objects", () => {
    expect(a.target([{ crawlId: ID, outputId: "report" }])).toEqual([{ crawlId: ID, outputId: "report" }]);
    expect(() => a.target([{ crawlId: ID, outputId: "pdf" }])).toThrow(/outputId/);
    expect(() => a.target([{ crawlId: "../x", outputId: "report" }])).toThrow(/crawlId/);
    expect(() => a.target([])).toThrow();
  });
  it("checks a spec, and keeps no extra keys", () => {
    expect(a.make([{ crawlId: ID, spec: { ...spec, extra: 1 } }])[0].spec).toEqual(spec);
    expect(() => a.make([{ crawlId: ID, spec: { ...spec, reportMd: "yes" } }])).toThrow(/reportMd/);
    expect(() => a.make([{ crawlId: ID, spec: { ...spec, sitemap: { formats: ["xml", "xml"], all: false } } }])).toThrow(/repeats/);
    expect(() => a.make([{ crawlId: ID, spec: { ...spec, sitemap: { formats: ["html"], all: false } } }])).toThrow();
    expect(() => a.make([{ crawlId: ID, spec: { ...spec, sitemap: { formats: [], all: false } } }])).toThrow();
    expect(a.make([{ crawlId: ID, spec: { ...spec, sitemap: null } }])[0].spec.sitemap).toBeNull();
  });
  it("accepts an origin and a path, and nothing else", () => {
    const ok = { crawlId: ID, outputId: "sitemap", origin: "https://example.com", path: "/blog" };
    expect(a.tree([ok])[0]).toEqual(ok);
    expect(a.tree([{ ...ok, origin: "http://localhost:3000" }])[0].origin).toBe("http://localhost:3000");
    for (const origin of ["javascript:x", "file:///etc", "https://example.com/", "https://u:p@example.com", "example.com", "https://example.com/a"]) {
      expect(() => a.tree([{ ...ok, origin }]), origin).toThrow(/origin/);
    }
    expect(() => a.tree([{ ...ok, path: "blog" }])).toThrow(/path/);
    expect(() => a.tree([{ ...ok, path: "" }])).toThrow(/path/);
    expect(() => a.tree([{ ...ok, path: `/${"a".repeat(4096)}` }])).toThrow(/path/);
  });
  it("limits rows paging and the search line", () => {
    const ok = { crawlId: ID, outputId: "sitemap", offset: 0, limit: 500, search: "a\nb" };
    expect(a.rows([ok])[0].search).toBe("a b");
    expect(() => a.rows([{ ...ok, limit: 501 }])).toThrow();
    expect(() => a.rows([{ ...ok, limit: 0 }])).toThrow();
    expect(() => a.rows([{ ...ok, offset: -1 }])).toThrow();
    expect(() => a.rows([{ ...ok, search: "x".repeat(201) }])).toThrow();
  });
  it("declares the channels, none of which takes a path", () => {
    const names = Object.keys(IPC).filter((n) => n.startsWith("outputs:"));
    expect(names.sort()).toEqual(["outputs:changed", "outputs:list", "outputs:make", "outputs:remove", "outputs:report", "outputs:save-as",
      "outputs:show", "outputs:sitemap-origins", "outputs:sitemap-rows", "outputs:sitemap-tree"]);
    expect(IPC["outputs:changed"].kind).toBe("event");
  });
});
