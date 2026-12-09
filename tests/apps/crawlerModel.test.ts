import { describe, expect, it } from "vitest";
import type { Crawl } from "../../shared/collections/crawls";
import type { CrawlProgress, Overview } from "../../shared/crawl/types";
import { isFilterOfView, isColumnOfView, viewById, VIEW_IDS } from "../../shared/crawl/views";
import {
  actionsFor, countSummary, exportQuery, filterOptions, initialQuery, pickIssue, queryKey, queryReducer, reconcileSelection, rowsQuery, statsFor,
  summarise, titleCount, viewState,
} from "../../renderer/apps/crawler/crawlerModel";

const record: Crawl = {
  id: "0123456789abcdef", createdAt: 1, updatedAt: 1, name: "example.com", startUrl: "https://example.com/", mode: "raw",
  status: "done", urlCount: 40, issueCount: 7, startedAt: 1, finishedAt: 2,
};
const progress: CrawlProgress = {
  crawlId: record.id, status: "running", crawled: 12, queued: 30, discovered: 42, errors: 2, issues: 5, elapsedMs: 65_000, perSecond: 3.25, epoch: 9,
};

describe("query reducer", () => {
  it("starts on the internal view with its default sort", () => {
    const s = initialQuery();
    expect(s).toMatchObject({ view: "internal", filter: "all", search: "", sort: "crawledAt", dir: "asc", selected: null });
  });
  it("changing view resets filter, sort, search and selection", () => {
    let s = initialQuery();
    s = queryReducer(s, { type: "filter", filter: "html" });
    s = queryReducer(s, { type: "search", search: "blog" });
    s = queryReducer(s, { type: "select", index: 3, id: 44 });
    s = queryReducer(s, { type: "view", view: "images" });
    expect(s).toEqual(viewState("images"));
    expect(s).toMatchObject({ filter: "all", search: "", sort: "size", dir: "desc", selected: null });
  });
  it("every view's default sort belongs to the view", () => {
    for (const v of VIEW_IDS) expect(isColumnOfView(v, viewById(v).defaultSort.column)).toBe(true);
  });
  it("toggles direction on a sorted column and starts ascending on a new one", () => {
    let s = initialQuery();
    s = queryReducer(s, { type: "sort", column: "crawledAt" });
    expect(s.dir).toBe("desc");
    s = queryReducer(s, { type: "sort", column: "crawledAt" });
    expect(s.dir).toBe("asc");
    s = queryReducer(s, { type: "sort", column: "title" });
    expect(s).toMatchObject({ sort: "title", dir: "asc" });
  });
  it("clears the selection when the rows change but not when the same value is set again", () => {
    let s = queryReducer(initialQuery(), { type: "select", index: 1, id: 5 });
    expect(queryReducer(s, { type: "filter", filter: "all" })).toBe(s);
    expect(queryReducer(s, { type: "search", search: "" })).toBe(s);
    s = queryReducer(s, { type: "filter", filter: "html" });
    expect(s.selected).toBeNull();
    expect(queryReducer(s, { type: "deselect" })).toBe(s);
  });
  it("caps the search", () => {
    expect(queryReducer(initialQuery(), { type: "search", search: "x".repeat(300) }).search).toHaveLength(200);
  });
  it("picking an issue shows its view and filter", () => {
    const s = pickIssue(initialQuery(), "titles", "title_missing");
    expect(s).toMatchObject({ view: "titles", filter: "title_missing", search: "", selected: null, sort: "title" });
    expect(isFilterOfView(s.view, s.filter)).toBe(true);
    const again = queryReducer(s, { type: "pick", view: "titles", filter: "all" });
    expect(again).toMatchObject({ view: "titles", filter: "all" });
  });
  it("picking in the same view keeps the chosen sort", () => {
    let s = queryReducer(viewState("titles"), { type: "sort", column: "titleLen" });
    s = queryReducer(s, { type: "pick", view: "titles", filter: "title_long" });
    expect(s).toMatchObject({ sort: "titleLen", dir: "asc", filter: "title_long" });
  });
  it("builds the rows and export queries", () => {
    const s = queryReducer(initialQuery(), { type: "search", search: " blog " });
    expect(rowsQuery("c1", s, 100, 100)).toEqual({
      crawlId: "c1", view: "internal", filter: "all", search: "blog", sort: "crawledAt", dir: "asc", offset: 100, limit: 100,
    });
    expect(exportQuery("c1", s)).not.toHaveProperty("offset");
  });
  it("keys the query without the selection", () => {
    const a = initialQuery();
    expect(queryKey("c1", a)).toBe(queryKey("c1", queryReducer(a, { type: "select", index: 0, id: 1 })));
    expect(queryKey("c1", a)).not.toBe(queryKey("c2", a));
    expect(queryKey("c1", a)).not.toBe(queryKey("c1", queryReducer(a, { type: "sort", column: "title" })));
  });
});

describe("top bar actions", () => {
  it("running: pause and stop, no form", () => {
    expect(actionsFor("running", true)).toEqual({ form: false, actions: [{ id: "pause", enabled: true }, { id: "stop", enabled: true }] });
  });
  it("analysing: nothing to press", () => {
    expect(actionsFor("analysing", true)).toEqual({ form: false, actions: [] });
  });
  it("paused and interrupted: resume and stop, resume waits for another running crawl", () => {
    for (const s of ["paused", "interrupted"] as const) {
      expect(actionsFor(s, false).actions).toEqual([{ id: "resume", enabled: true }, { id: "stop", enabled: true }]);
      expect(actionsFor(s, true).actions.every((a) => !a.enabled)).toBe(true);
    }
  });
  it("finished or no crawl: the start form", () => {
    for (const s of ["done", "stopped", "failed", null] as const) expect(actionsFor(s, false)).toEqual({ form: true, actions: [] });
  });
});

describe("summary and stats", () => {
  it("prefers live progress for the crawl it belongs to", () => {
    const s = summarise(record.id, { ...record, status: "running" }, progress)!;
    expect(s).toMatchObject({ status: "running", urls: 12, issues: 5, perSecond: 3.25, startUrl: "https://example.com/" });
    expect(statsFor(s).map((x) => x.key)).toEqual(["crawled", "queued", "errors", "issues", "rate", "elapsed"]);
    expect(statsFor(s).find((x) => x.key === "elapsed")?.value).toBe("1:05");
    expect(statsFor(s).find((x) => x.key === "errors")?.tone).toBe("danger");
  });
  it("ignores progress of another crawl and falls back to the record", () => {
    const s = summarise(record.id, record, { ...progress, crawlId: "ffffffffffffffff" })!;
    expect(s).toMatchObject({ status: "done", urls: 40, issues: 7, counters: null });
    expect(statsFor(s).map((x) => x.key)).toEqual(["crawled", "issues"]);
  });
  it("hides the rate once the crawl is no longer running", () => {
    const s = summarise(record.id, record, { ...progress, status: "paused" })!;
    expect(statsFor(s).some((x) => x.key === "rate")).toBe(false);
  });
  it("knows a crawl from progress alone, and none from nothing", () => {
    expect(summarise(record.id, null, progress)?.startUrl).toBe("");
    expect(summarise(record.id, null, null)).toBeNull();
    expect(summarise(null, record, progress)).toBeNull();
  });
});

describe("filters and counts", () => {
  const overview = { issues: [], views: {}, filters: { "titles:all": 10, "titles:title_missing": 3 }, totals: {} } as unknown as Overview;
  it("lists predicates then issues, with counts", () => {
    const opts = filterOptions("titles", overview);
    expect(opts[0]).toEqual({ value: "all", label: "All (10)" });
    expect(opts.find((o) => o.value === "title_missing")?.label).toBe("Title missing (3)");
    expect(opts.find((o) => o.value === "title_long")?.label).toMatch(/\(0\)$/);
  });
  it("lists plain labels while the overview loads", () => {
    expect(filterOptions("titles", null)[0]).toEqual({ value: "all", label: "All" });
  });
  it("summarises counts", () => {
    expect(countSummary(1204, 5310)).toBe("1,204 of 5,310");
    expect(countSummary(5310, 5310)).toBe("5,310");
    expect(countSummary(5, null)).toBe("5");
    expect(titleCount(1)).toBe("1 URL");
    expect(titleCount(5310)).toBe("5,310 URLs");
  });
});

describe("reconcileSelection", () => {
  // Row ids by index: a live crawl reorders them between loads.
  const ids = (list: (number | undefined)[]) => (i: number) => list[i];
  it("keeps the same object while the id is still at its index", () => {
    const sel = { index: 1, id: 20 };
    expect(reconcileSelection(sel, ids([10, 20, 30]), 3)).toBe(sel);
    expect(reconcileSelection(null, ids([10]), 1)).toBeNull();
  });
  it("moves the highlight to where the id went", () => {
    expect(reconcileSelection({ index: 1, id: 20 }, ids([20, 10, 30]), 3)).toEqual({ index: 0, id: 20 });
  });
  it("drops the highlight but keeps the id when the row is gone", () => {
    expect(reconcileSelection({ index: 1, id: 20 }, ids([10, 11, 30]), 3)).toEqual({ index: null, id: 20 });
  });
  it("brings the highlight back when a dropped row reappears", () => {
    expect(reconcileSelection({ index: null, id: 20 }, ids([10, 20]), 2)).toEqual({ index: 1, id: 20 });
    const gone = { index: null, id: 20 };
    expect(reconcileSelection(gone, ids([10, 11]), 2)).toBe(gone);
  });
  it("does not judge a row that is not loaded yet", () => {
    const sel = { index: 150, id: 20 };
    expect(reconcileSelection(sel, ids([10, 11]), 400)).toBe(sel);
    const loadedLater = { index: 1, id: 20 };
    expect(reconcileSelection(loadedLater, ids([10, undefined]), 2)).toBe(loadedLater);
  });
  it("is applied by the reducer", () => {
    const s = queryReducer(initialQuery(), { type: "select", index: 3, id: 9 });
    expect(queryReducer(s, { type: "reconcile", selected: { index: null, id: 9 } }).selected).toEqual({ index: null, id: 9 });
  });
});
