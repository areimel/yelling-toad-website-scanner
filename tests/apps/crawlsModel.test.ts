import { describe, expect, it } from "vitest";
import {
  canDelete, canResume, countLabel, crawlDuration, durationLabel, filterCrawls, sortCrawls, startedLabel,
  statusLabel, statusTone, validName,
} from "../../renderer/apps/crawls/crawlsModel";
import { CRAWL_STATUSES } from "../../shared/crawl/status";

describe("crawls model", () => {
  it("sorts newest first", () => {
    const list = [{ id: "a", startedAt: 1 }, { id: "b", startedAt: 3 }, { id: "c", startedAt: 2 }];
    expect(sortCrawls(list).map((c) => c.id)).toEqual(["b", "c", "a"]);
    expect(list[0].id).toBe("a");
  });

  it("filters by name or address, ignoring case", () => {
    const list = [{ name: "Shop", startUrl: "https://a.test/" }, { name: "Blog", startUrl: "https://shop.example/" }, { name: "Docs", startUrl: "https://d.test" }];
    expect(filterCrawls(list, "shop").map((c) => c.name)).toEqual(["Shop", "Blog"]);
    expect(filterCrawls(list, "  ")).toHaveLength(3);
    expect(filterCrawls(list, "zzz")).toEqual([]);
  });

  it("labels and tones every status", () => {
    for (const s of CRAWL_STATUSES) expect(statusLabel(s)).toMatch(/^[A-Z][a-z]+$/);
    expect(statusTone("running")).toBe("accent");
    expect(statusTone("analysing")).toBe("accent");
    expect(statusTone("done")).toBe("success");
    expect(statusTone("failed")).toBe("danger");
    expect(statusTone("paused")).toBe("muted");
    expect(statusTone("interrupted")).toBe("muted");
    expect(statusTone("stopped")).toBe("muted");
  });

  it("resumes paused and interrupted, and refuses to delete a live crawl", () => {
    expect(CRAWL_STATUSES.filter(canResume)).toEqual(["paused", "interrupted"]);
    expect(CRAWL_STATUSES.filter((s) => !canDelete(s))).toEqual(["running", "analysing"]);
  });

  it("formats durations", () => {
    expect(durationLabel(38_000)).toBe("38 s");
    expect(durationLabel(252_000)).toBe("4 min 12 s");
    expect(durationLabel(60_000)).toBe("1 min 00 s");
    expect(durationLabel(3_900_000)).toBe("1 h 05 min");
    expect(durationLabel(null)).toBe("—");
    expect(durationLabel(-5)).toBe("—");
    expect(crawlDuration({ startedAt: 1000, finishedAt: 253_000 })).toBe(252_000);
    expect(crawlDuration({ startedAt: 1000, finishedAt: null })).toBeNull();
  });

  it("formats the start time against a fixed clock", () => {
    const now = new Date(2026, 11, 9, 12, 0, 0).getTime();
    expect(startedLabel(now - 20_000, now)).toBe("Just now");
    expect(startedLabel(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(startedLabel(now - 3_600_000, now)).toBe("1 hour ago");
    expect(startedLabel(now - 3 * 3_600_000, now)).toBe("3 hours ago");
    expect(startedLabel(new Date(2026, 10, 2, 9).getTime(), now)).toBe("2 Nov");
    expect(startedLabel(new Date(2025, 0, 15, 9).getTime(), now)).toBe("15 Jan 2025");
  });

  it("counts and validates names", () => {
    expect(countLabel(1)).toBe("1 crawl");
    expect(countLabel(12)).toBe("12 crawls");
    expect(validName("  ")).toBe(false);
    expect(validName(" a ")).toBe(true);
    expect(validName("x".repeat(121))).toBe(false);
  });
});
