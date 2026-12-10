import { describe, expect, it } from "vitest";
import { BUNDLE_EXCLUDED, checkDataWrite } from "../../electron/features/crawl/crawlDataPolicy";

describe("checkDataWrite", () => {
  it("leaves other collections alone", () => {
    for (const op of ["create", "update", "remove", "restore", "reorder"] as const) expect(checkDataWrite("notes", op, { title: "x" })).toBeNull();
  });
  it("lets a crawl be renamed", () => {
    expect(checkDataWrite("crawls", "update", { name: "My site" })).toBeNull();
  });
  it("refuses every other change to a crawl", () => {
    for (const op of ["create", "remove", "restore", "reorder"] as const) expect(checkDataWrite("crawls", op, { name: "x" })).not.toBeNull();
    for (const patch of [{}, { status: "done" }, { name: "x", status: "done" }, { urlCount: 9 }, { name: 5 }, null, "name", ["name"], undefined]) {
      expect(checkDataWrite("crawls", "update", patch), JSON.stringify(patch)).not.toBeNull();
    }
  });
  it("keeps crawls and jobs out of exports and imports, and schedules in", () => {
    expect([...BUNDLE_EXCLUDED]).toEqual(["crawls", "jobs"]);
    expect(BUNDLE_EXCLUDED).not.toContain("schedules");
  });
  it("lets a queued job be removed or reordered, nothing else", () => {
    for (const op of ["remove", "reorder"] as const) expect(checkDataWrite("jobs", op)).toBeNull();
    for (const op of ["create", "update", "restore"] as const) expect(checkDataWrite("jobs", op, { startUrl: "x" })).toMatch(/removed or reordered/);
  });
  it("refuses every page write to a schedule", () => {
    for (const op of ["create", "update", "remove", "restore", "reorder"] as const) expect(checkDataWrite("schedules", op, { enabled: true })).toMatch(/Schedules tab/);
  });
  it("applies the command line tool refusal to crawls only", () => {
    const cli = { owner: "cli" as const };
    expect(checkDataWrite("jobs", "remove", undefined, cli)).toBeNull();
    expect(checkDataWrite("schedules", "update", {}, cli)).toMatch(/Schedules tab/);
  });
});

describe("checkDataWrite while the command line tool crawls", () => {
  it("refuses even a rename, and leaves other collections alone", () => {
    const cli = { owner: "cli" as const };
    expect(checkDataWrite("crawls", "update", { name: "x" }, cli)).toMatch(/command line tool/);
    expect(checkDataWrite("notes", "update", { title: "x" }, cli)).toBeNull();
    expect(checkDataWrite("crawls", "update", { name: "x" }, { owner: "app" })).toBeNull();
    expect(checkDataWrite("crawls", "update", { name: "x" }, null)).toBeNull();
  });
});
