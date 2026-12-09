import { describe, expect, it } from "vitest";
import { applyCollections, buildBundle, healBundle } from "../../electron/store/bundle";
import { createCollection } from "../../electron/store/collectionCore";
import { brand } from "../../shared/brand";
import { notes, tasks } from "./fixtures";
import { defaultSettings } from "../../shared/settings";

const KNOWN = ["notes", "tasks", "snippets"];

describe("bundle", () => {
  it("round-trips through JSON into fresh collections", () => {
    const n = createCollection(notes);
    const t = createCollection(tasks);
    n.create({ title: "Hello", body: "World", pinned: true });
    t.create({ title: "One", due: "2026-01-02" });
    t.create({ title: "Two", done: true });
    const settings = { ...defaultSettings(), lightTheme: "kraft" as const, accent: "#112233" };

    const json = JSON.stringify(buildBundle(settings, { notes: n.list(), tasks: t.list(), snippets: [] } as never, new Date("2026-11-17T10:00:00Z")));
    const bundle = healBundle(JSON.parse(json), KNOWN);
    expect(bundle).not.toBeNull();
    expect(bundle?.format).toBe(brand.packageName);
    expect(bundle?.exportedAt).toBe("2026-11-17T10:00:00.000Z");
    expect(bundle?.settings).toEqual(settings);

    const n2 = createCollection(notes);
    const t2 = createCollection(tasks);
    n2.replaceAll((bundle?.collections as Record<string, unknown> | undefined)?.notes);
    t2.replaceAll((bundle?.collections as Record<string, unknown> | undefined)?.tasks);
    expect(n2.list()).toEqual(n.list());
    expect(t2.list()).toEqual(t.list());
  });

  it("rejects what is not a bundle of this app", () => {
    const ok = buildBundle(defaultSettings(), { notes: [], tasks: [], snippets: [] } as never);
    expect(healBundle(ok, KNOWN)).not.toBeNull();
    for (const raw of [undefined, null, 5, "x", [], {}, { ...ok, format: "other-app" }, { ...ok, version: 2 }, { ...ok, version: "1" }, { ...ok, version: 0 }]) {
      expect(healBundle(raw, KNOWN), JSON.stringify(raw)).toBeNull();
    }
  });

  it("ignores unknown collections; a malformed body gives no collections and no settings", () => {
    const b = healBundle({ format: brand.packageName, version: 1, collections: { notes: "no", evil: [1], constructor: [1] }, settings: 7 }, KNOWN);
    expect(b?.collections).toEqual({});
    expect(b?.settings).toEqual({});
    expect(b?.exportedAt).toBe("");
  });

  it("returns only the collections and settings the file contains, so a partial import leaves the rest alone", () => {
    const b = healBundle({ format: brand.packageName, version: 1, collections: { tasks: [{ title: "x" }] }, settings: { mode: "dark", theme: "nope" } }, KNOWN);
    expect(Object.keys(b?.collections ?? {})).toEqual(["tasks"]);
    expect(b?.settings).toEqual({ mode: "dark" });
    const empty = healBundle({ format: brand.packageName, version: 1, collections: { notes: [] } }, KNOWN);
    expect(empty?.collections).toEqual({ notes: [] });     // an empty list is present: it replaces
    expect(empty?.settings).toEqual({});
  });

  it("items inside a bundle are healed on import, not trusted", () => {
    const b = healBundle({ format: brand.packageName, version: 1, collections: { tasks: [{ title: "ok" }, { title: "" }, "x", { title: "y", done: "no" }] } }, KNOWN);
    const t = createCollection(tasks);
    t.replaceAll((b?.collections as Record<string, unknown> | undefined)?.tasks);
    expect(t.list().map((r) => r.title)).toEqual(["ok", "y"]);
  });
});

describe("applyCollections", () => {
  const bundleWith = (collections: Record<string, unknown[]>) =>
    healBundle({ format: brand.packageName, version: 1, exportedAt: "", settings: {}, collections }, KNOWN)!;

  it("replaces only the collections the bundle holds and counts them", () => {
    const n = createCollection(notes);
    const t = createCollection(tasks);
    t.create({ title: "Keep me" });
    const counts = applyCollections(bundleWith({ notes: [{ title: "A" }, { title: "B" }] }), { notes: n, tasks: t } as never, undefined, KNOWN);
    expect(counts).toEqual({ notes: 2 });
    expect(t.list().map((x) => x.title)).toEqual(["Keep me"]);
  });

  it("puts back the collections already replaced when a later step fails", () => {
    const n = createCollection(notes);
    const t = createCollection(tasks);
    n.create({ title: "Old note" });
    t.create({ title: "Old task" });
    const before = n.list();
    const failing = { list: () => t.list(), replaceAll: () => { throw new Error("disk full"); } };
    expect(() => applyCollections(bundleWith({ notes: [{ title: "New" }], tasks: [{ title: "New" }] }), { notes: n, tasks: failing } as never, undefined, KNOWN))
      .toThrow("disk full");
    expect(n.list()).toEqual(before);
  });

  it("puts everything back when the settings step fails", () => {
    const n = createCollection(notes);
    n.create({ title: "Old note" });
    const before = n.list();
    expect(() => applyCollections(bundleWith({ notes: [{ title: "New" }] }), { notes: n } as never, () => { throw new Error("nope"); }, KNOWN))
      .toThrow("nope");
    expect(n.list()).toEqual(before);
  });
});
