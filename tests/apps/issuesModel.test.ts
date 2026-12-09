import { describe, expect, it } from "vitest";
import {
  METER_SEGMENTS, groupIssues, isSelectedIssue, litSegments, looksUnfinished, moveFocus, pickTarget, rowOrder, selectedHelp, totalIssues,
} from "../../renderer/apps/crawler/issuesModel";
import type { Overview } from "../../shared/crawl/types";

const totals = { discovered: 10, crawled: 10, internal: 8, external: 2, errors: 0, warnings: 0, notices: 0 };
function overview(issues: { id: string; count: number }[]): Overview {
  return { issues: issues as Overview["issues"], views: {} as Overview["views"], filters: {}, totals };
}

describe("groupIssues", () => {
  const groups = groupIssues(overview([
    { id: "status_4xx", count: 5 },
    { id: "title_missing", count: 12 },
    { id: "title_long", count: 30 },
    { id: "title_short", count: 30 },
    { id: "desc_missing", count: 8 },
  ]));

  it("returns the three severities in order", () => {
    expect(groups.map((g) => g.severity)).toEqual(["error", "warning", "notice"]);
    expect(groups.map((g) => g.label)).toEqual(["Errors", "Warnings", "Notices"]);
  });
  it("sorts rows by count, then catalogue order", () => {
    expect(groups[0].rows.map((r) => r.id)).toEqual(["title_missing", "status_4xx"]);
    expect(groups[2].rows.map((r) => r.id)).toEqual(["title_long", "title_short"]);
  });
  it("totals add up and every non-empty severity lights its meter", () => {
    expect(groups.map((g) => g.total)).toEqual([17, 8, 60]);
    expect(totalIssues(groups)).toBe(85);
    expect(groups.map((g) => g.lit)).toEqual([litSegments(17, 85), litSegments(8, 85), litSegments(60, 85)]);
    expect(groups.every((g) => g.lit > 0)).toBe(true);
  });
  it("scales row shares to the largest count and carries view and help", () => {
    expect(groups[2].rows[0].share).toBe(1);
    expect(groups[0].rows[1].share).toBeCloseTo(5 / 30);
    expect(groups[0].rows[1].view).toBe("response");
    expect(groups[0].rows[1].help.length).toBeGreaterThan(10);
  });
  it("ignores unknown ids and non-positive counts", () => {
    const g = groupIssues(overview([{ id: "nope", count: 9 }, { id: "status_5xx", count: 0 }, { id: "status_4xx", count: -2 }]));
    expect(totalIssues(g)).toBe(0);
    expect(g.every((x) => x.rows.length === 0 && x.lit === 0)).toBe(true);
  });
  it("handles an empty overview", () => {
    expect(groupIssues(overview([])).map((g) => g.total)).toEqual([0, 0, 0]);
  });
});

describe("litSegments", () => {
  it("is 0 only for no issues and at least 1 otherwise", () => {
    expect(litSegments(0, 10)).toBe(0);
    expect(litSegments(-1, 10)).toBe(0);
    expect(litSegments(Number.NaN, 10)).toBe(0);
    expect(litSegments(3, 0)).toBe(0);
    expect(litSegments(1, 1_000_000)).toBeGreaterThanOrEqual(1);
  });
  it("lights every segment when the severity is all the issues", () => {
    expect(litSegments(41, 41)).toBe(METER_SEGMENTS);
    expect(litSegments(9, 5)).toBe(METER_SEGMENTS);
  });
  it("is logarithmic: a few serious issues among many still read as loud", () => {
    // 6 of 41 would light 3 segments on a linear scale.
    expect(litSegments(6, 41)).toBe(Math.round((METER_SEGMENTS * Math.log(7)) / Math.log(42)));
    expect(litSegments(6, 41)).toBeGreaterThanOrEqual(10);
    expect(litSegments(6, 41)).toBeLessThan(litSegments(41, 41));
  });
  it("never lights fewer segments for a bigger count", () => {
    let last = 0;
    for (let n = 0; n <= 200; n++) { const l = litSegments(n, 200); expect(l).toBeGreaterThanOrEqual(last); last = l; }
  });
});

describe("selection", () => {
  const groups = groupIssues(overview([{ id: "status_4xx", count: 5 }, { id: "title_long", count: 3 }]));
  it("matches the issue and its view", () => {
    const row = groups[0].rows[0];
    expect(isSelectedIssue(row, "response", "status_4xx")).toBe(true);
    expect(isSelectedIssue(row, "titles", "status_4xx")).toBe(false);
    expect(isSelectedIssue(row, "response", "all")).toBe(false);
  });
  it("picks, or clears when already selected", () => {
    const row = groups[0].rows[0];
    expect(pickTarget(row, "internal", "all")).toEqual({ view: "response", filter: "status_4xx" });
    expect(pickTarget(row, "response", "status_4xx")).toEqual({ view: "response", filter: "all" });
  });
  it("finds the help of the selected issue", () => {
    expect(selectedHelp(groups, "titles", "title_long")).toContain("title");
    expect(selectedHelp(groups, "titles", "all")).toBeNull();
  });
  it("lists rows in panel order", () => {
    expect(rowOrder(groups)).toEqual(["status_4xx", "title_long"]);
  });
});

describe("moveFocus", () => {
  it("moves and clamps", () => {
    expect(moveFocus(0, 4, "ArrowDown")).toBe(1);
    expect(moveFocus(3, 4, "ArrowDown")).toBe(3);
    expect(moveFocus(0, 4, "ArrowUp")).toBe(0);
    expect(moveFocus(2, 4, "Home")).toBe(0);
    expect(moveFocus(1, 4, "End")).toBe(3);
  });
  it("ignores other keys and empty lists", () => {
    expect(moveFocus(0, 4, "a")).toBeNull();
    expect(moveFocus(0, 0, "ArrowDown")).toBeNull();
    expect(moveFocus(-1, 3, "ArrowDown")).toBe(1);
  });
});

describe("looksUnfinished", () => {
  it("is true while URLs are queued or nothing is counted", () => {
    expect(looksUnfinished({ ...totals, crawled: 4 })).toBe(true);
    expect(looksUnfinished({ ...totals, discovered: 0, crawled: 0 })).toBe(true);
    expect(looksUnfinished(totals)).toBe(false);
  });
});
