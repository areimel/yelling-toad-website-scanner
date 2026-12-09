import { describe, expect, it } from "vitest";
import { COLUMNS, COLUMN_IDS } from "../../shared/crawl/columns";
import {
  ISSUES, ISSUE_BY_ID, ISSUE_GROUPS, ISSUE_IDS, LIVE_ISSUE_IDS, POST_ISSUE_IDS, SEVERITIES,
  type IssueId, type LiveIssueId, type PostIssueId,
} from "../../shared/crawl/issues";
import type { ColumnId } from "../../shared/crawl/columns";
import type { FilterId, PredicateId, ViewId } from "../../shared/crawl/views";

// Compile-time: the id types are literal unions, not string, so Record<LiveIssueId, ...> is exhaustive.
type Literal<T> = string extends T ? false : true;
const literalIds: [Literal<IssueId>, Literal<LiveIssueId>, Literal<PostIssueId>, Literal<ColumnId>, Literal<ViewId>,
  Literal<PredicateId>, Literal<FilterId>] = [true, true, true, true, true, true, true];
import {
  FILTER_IDS, PREDICATES, PREDICATE_IDS, VIEWS, VIEW_IDS, filterLabel, filtersOfView, isColumnOfView, isFilterOfView,
  issuesOfView, viewById,
} from "../../shared/crawl/views";
import { crawlIpc } from "../../shared/ipc/crawl";

const unique = (xs: readonly string[]): boolean => new Set(xs).size === xs.length;

/** First character not lowercase; no later word starts with a capital followed by lowercase ("Page Titles"). */
function sentenceCase(label: string): boolean {
  const words = label.split(/\s+/);
  if (/^[a-z]/.test(words[0])) return false;
  return words.slice(1).every((w) => !/^\(?[A-Z][a-z]+/.test(w) || w === "JavaScript");
}

const LABELS: [string, string][] = [
  ...ISSUES.map((i): [string, string] => [`issue ${i.id}`, i.label]),
  ...VIEWS.map((v): [string, string] => [`view ${v.id}`, v.label]),
  ...Object.entries(PREDICATES).map(([id, p]): [string, string] => [`predicate ${id}`, p.label]),
  ...Object.entries(COLUMNS).map(([id, c]): [string, string] => [`column ${id}`, c.label]),
  ...ISSUE_GROUPS.map((g): [string, string] => [`group ${g.id}`, g.label]),
  ...SEVERITIES.map((s): [string, string] => [`severity ${s.id}`, s.label]),
];

describe("crawl contracts", () => {
  it("id types are literal unions", () => {
    expect(literalIds.every(Boolean)).toBe(true);
  });

  it("ids are unique everywhere", () => {
    expect(unique(ISSUE_IDS)).toBe(true);
    expect(unique(VIEW_IDS)).toBe(true);
    expect(unique(VIEWS.map((v) => v.id))).toBe(true);
    expect(unique(PREDICATE_IDS)).toBe(true);
    expect(unique(COLUMN_IDS)).toBe(true);
    expect(unique(FILTER_IDS)).toBe(true);
    expect(unique(ISSUE_GROUPS.map((g) => g.id))).toBe(true);
  });

  it("VIEWS lists every view id once, in order", () => {
    expect(VIEWS.map((v) => v.id)).toEqual([...VIEW_IDS]);
    for (const id of VIEW_IDS) expect(viewById(id).id).toBe(id);
  });

  it("every issue points at a view, a group and a severity that exist", () => {
    const groups = ISSUE_GROUPS.map((g) => g.id) as string[];
    for (const i of ISSUES) {
      expect(VIEW_IDS, i.id).toContain(i.view);
      expect(groups, i.id).toContain(i.group);
      expect(SEVERITIES.map((s) => s.id), i.id).toContain(i.severity);
      expect(ISSUE_BY_ID[i.id]).toBe(i);
      expect(i.help, i.id).toMatch(/^\S.*\.$/);
    }
  });

  it("issues are listed in group order", () => {
    const order = ISSUES.map((i) => ISSUE_GROUPS.findIndex((g) => g.id === i.group));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("every view's columns exist, start with address, and include its default sort", () => {
    for (const v of VIEWS) {
      expect(v.columns[0], v.id).toBe("address");
      expect(unique(v.columns), v.id).toBe(true);
      for (const c of v.columns) expect(Object.hasOwn(COLUMNS, c), `${v.id}.${c}`).toBe(true);
      expect(v.columns, v.id).toContain(v.defaultSort.column);
      expect(isColumnOfView(v.id, v.defaultSort.column)).toBe(true);
      expect(v.predicates[0], v.id).toBe("all");
      for (const p of v.predicates) expect(Object.hasOwn(PREDICATES, p), `${v.id}.${p}`).toBe(true);
    }
  });

  it("every predicate id has a label and filter labels resolve", () => {
    for (const id of PREDICATE_IDS) expect(PREDICATES[id].label.length).toBeGreaterThan(0);
    expect(PREDICATES.all.label).toBe("All");
    for (const id of FILTER_IDS) expect(filterLabel(id).length).toBeGreaterThan(0);
  });

  it("filtersOfView is predicates then that view's issues", () => {
    const response = filtersOfView("response");
    expect(response.slice(0, 7)).toEqual(["all", "2xx", "3xx", "4xx", "5xx", "blocked", "unreachable"]);
    expect(response).toContain("broken_external_link");
    expect(isFilterOfView("response", "status_4xx")).toBe(true);
    expect(isFilterOfView("titles", "status_4xx")).toBe(false);
    expect(isFilterOfView("internal", "html")).toBe(true);
    expect(isFilterOfView("url", "html")).toBe(false);
    expect(isFilterOfView("url", "nonsense")).toBe(false);
    expect(isColumnOfView("images", "title")).toBe(false);
    expect(issuesOfView("titles").map((i) => i.id)).toEqual(
      ["title_missing", "title_multiple", "title_duplicate", "title_long", "title_short"]);
  });

  it("every view has at least one filter beyond all", () => {
    for (const id of VIEW_IDS) expect(filtersOfView(id).length, id).toBeGreaterThan(1);
  });

  it("live and post issue ids partition the catalogue", () => {
    expect(new Set([...LIVE_ISSUE_IDS, ...POST_ISSUE_IDS])).toEqual(new Set(ISSUE_IDS));
    expect(LIVE_ISSUE_IDS.length + POST_ISSUE_IDS.length).toBe(ISSUE_IDS.length);
    for (const id of LIVE_ISSUE_IDS) expect(ISSUE_BY_ID[id].phase).toBe("live");
    for (const id of POST_ISSUE_IDS) expect(ISSUE_BY_ID[id].phase).toBe("post");
  });

  it("labels are sentence case and at most 40 characters", () => {
    for (const [what, label] of LABELS) {
      expect(label.length, what).toBeGreaterThan(0);
      expect(label.length, what).toBeLessThanOrEqual(40);
      expect(sentenceCase(label), `${what}: ${label}`).toBe(true);
    }
  });

  it("crawl channel names follow the IPC naming rule", () => {
    const names = Object.keys(crawlIpc);
    expect(names.length).toBe(14);
    for (const name of names) expect(name).toMatch(/^crawl:[a-z]+(-[a-z]+)*$/);
    expect(crawlIpc["crawl:progress"].kind).toBe("event");
    for (const name of names.filter((n) => n !== "crawl:progress")) {
      expect(crawlIpc[name as keyof typeof crawlIpc].kind, name).toBe("invoke");
    }
  });
});
