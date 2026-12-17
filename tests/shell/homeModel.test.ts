import { describe, expect, it } from "vitest";
import type { Job } from "../../shared/collections/jobs";
import type { Crawl } from "../../shared/collections/crawls";
import type { ChangelogEntry } from "../../shared/changelog";
import type { CrawlStatus } from "../../shared/crawl/status";
import {
  HOME_TILES, activeCrawl, newsEntries, recentCrawls, resumeCandidate, shouldRecheck, updateNotice, upNext,
} from "../../renderer/shell/home/homeModel";

const crawl = (id: string, status: CrawlStatus, startedAt: number): Crawl => ({
  id, createdAt: 0, updatedAt: 0, name: id, startUrl: `https://${id}.test/`, mode: "raw", status,
  urlCount: 1, issueCount: 0, startedAt, finishedAt: null,
} as Crawl);

const LIST = [crawl("a", "done", 1), crawl("b", "paused", 3), crawl("c", "interrupted", 4), crawl("d", "running", 5), crawl("e", "failed", 2)];

describe("recentCrawls", () => {
  it("returns the newest first, at most n", () => {
    expect(recentCrawls(LIST, 3).map((c) => c.id)).toEqual(["d", "c", "b"]);
    expect(recentCrawls([], 5)).toEqual([]);
  });
  it("does not change its input", () => {
    const copy = [...LIST];
    recentCrawls(LIST, 2);
    expect(LIST).toEqual(copy);
  });
});

describe("activeCrawl and resumeCandidate", () => {
  it("finds the running or analysing crawl", () => {
    expect(activeCrawl(LIST)?.id).toBe("d");
    expect(activeCrawl([crawl("x", "analysing", 1)])?.id).toBe("x");
    expect(activeCrawl([crawl("x", "done", 1)])).toBeNull();
  });
  it("picks the newest paused or interrupted crawl", () => {
    expect(resumeCandidate(LIST)?.id).toBe("c");
    expect(resumeCandidate([crawl("x", "done", 1), crawl("y", "stopped", 2)])).toBeNull();
  });
});

describe("newsEntries", () => {
  const e = (version: string): ChangelogEntry => ({ version, date: "", headline: version, summary: "", items: [] });
  it("keeps the first n entries", () => {
    expect(newsEntries([e("3"), e("2"), e("1")], 2).map((x) => x.version)).toEqual(["3", "2"]);
    expect(newsEntries([], 4)).toEqual([]);
  });
});

describe("update notice", () => {
  it("speaks only when a newer version is available", () => {
    expect(updateNotice({ state: "available", latest: { version: "0.2.0", name: "Second" } }))
      .toEqual({ title: "Version 0.2.0 is available", name: "Second", version: "0.2.0" });
    for (const state of ["off", "checking", "current", "failed"] as const) expect(updateNotice({ state, latest: null })).toBeNull();
    expect(updateNotice(null)).toBeNull();
  });
  it("asks again only while the check is running", () => {
    expect(shouldRecheck({ state: "checking", latest: null })).toBe(true);
    expect(shouldRecheck({ state: "current", latest: null })).toBe(false);
    expect(shouldRecheck(null)).toBe(false);
  });
});

describe("HOME_TILES", () => {
  it("has the six tiles, each with a distinct action", () => {
    expect(HOME_TILES.map((t) => t.action)).toEqual(["crawls", "jobs", "reports", "settings", "data-folder", "shortcuts"]);
  });
});

describe("upNext", () => {
  const job = (id: string, url: string, lastError = ""): Job => ({
    id, createdAt: 0, updatedAt: 0, startUrl: url, mode: "raw", source: "manual", scheduleId: null, lastError,
  } as Job);
  it("names the first job's host and counts the rest", () => {
    expect(upNext([job("a", "https://a.test/x"), job("b", "https://b.test/")])).toEqual({ host: "a.test", more: 1 });
    expect(upNext([job("a", "http://127.0.0.1:8080/")])).toEqual({ host: "127.0.0.1:8080", more: 0 });
  });
  it("skips jobs that could not start", () => {
    expect(upNext([job("a", "https://a.test/", "No"), job("b", "https://b.test/"), job("c", "https://c.test/")]))
      .toEqual({ host: "b.test", more: 1 });
    expect(upNext([job("a", "https://a.test/", "No")])).toBeNull();
    expect(upNext([])).toBeNull();
  });
});
