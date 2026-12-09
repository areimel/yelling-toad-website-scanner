import { describe, expect, it } from "vitest";
import { crawls } from "../../shared/collections/crawls";
import { CRAWL_MODES, CRAWL_STATUSES } from "../../shared/crawl/status";

const good = {
  name: "Example site", startUrl: "https://example.com/", mode: "raw", status: "done",
  urlCount: 12, issueCount: 3, startedAt: 1_700_000_000_000, finishedAt: 1_700_000_100_000,
};

describe("crawls spec", () => {
  it("is the version 1 collection with a cap of 10000", () => {
    expect([crawls.name, crawls.version, crawls.max]).toEqual(["crawls", 1, 10_000]);
  });

  it("keeps a good record as it is and drops unknown keys", () => {
    expect(crawls.heal({ ...good, id: "x", extra: 1 })).toEqual(good);
  });

  it("accepts every mode and status in the shared lists", () => {
    for (const mode of CRAWL_MODES) expect(crawls.heal({ ...good, mode })?.mode).toBe(mode);
    for (const status of CRAWL_STATUSES) expect(crawls.heal({ ...good, status })?.status).toBe(status);
  });

  it("trims the name and clips it to 120 characters; an empty name is unusable", () => {
    expect(crawls.heal({ ...good, name: "  spaced  " })?.name).toBe("spaced");
    expect(crawls.heal({ ...good, name: "n".repeat(300) })?.name).toHaveLength(120);
    expect(crawls.heal({ ...good, name: "   " })).toBeNull();
    expect(crawls.heal({ ...good, name: 5 })).toBeNull();
  });

  it("clips the start URL to 2048 characters and defaults a missing one to empty", () => {
    expect(crawls.heal({ ...good, startUrl: "u".repeat(3000) })?.startUrl).toHaveLength(2048);
    expect(crawls.heal({ ...good, startUrl: undefined })?.startUrl).toBe("");
  });

  it("rejects a bad mode or status (the record is dropped, never guessed)", () => {
    expect(crawls.heal({ ...good, mode: "fast" })).toBeNull();
    expect(crawls.heal({ ...good, mode: undefined })).toBeNull();
    expect(crawls.heal({ ...good, status: "exploded" })).toBeNull();
    expect(crawls.heal({ ...good, status: 1 })).toBeNull();
  });

  it("clips negative, fractional and non-numeric counts to whole numbers >= 0", () => {
    const r = crawls.heal({ ...good, urlCount: -5, issueCount: 2.9, startedAt: "soon" });
    expect(r).toMatchObject({ urlCount: 0, issueCount: 2, startedAt: 0 });
    expect(crawls.heal({ ...good, urlCount: NaN, issueCount: Infinity })).toMatchObject({ urlCount: 0, issueCount: 0 });
  });

  it("reads a missing, negative or invalid finish time as null", () => {
    for (const finishedAt of [undefined, null, -1, "x", NaN]) expect(crawls.heal({ ...good, finishedAt })?.finishedAt).toBeNull();
    expect(crawls.heal({ ...good, finishedAt: 0 })?.finishedAt).toBe(0);
  });

  it("returns null for anything that is not an object", () => {
    for (const x of [undefined, null, 0, 1, "x", true, [], [good], () => 1]) expect(crawls.heal(x)).toBeNull();
  });
});
