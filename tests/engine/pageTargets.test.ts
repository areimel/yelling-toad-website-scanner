// pageTargets and applyOutcome with the fetch type switches: pure, no network.
import { describe, expect, it } from "vitest";
import { DEFAULT_FETCH_TYPES, type FetchTypes } from "../../shared/crawl/fetchTypes";
import type { CrawlConfig } from "../../shared/crawl/types";
import type { PageFacts } from "../../shared/crawl/facts";
import { applyOutcome, pageTargets, type Outcome, type Target } from "../../electron/engine/pagePipeline";
import type { QueuedUrl } from "../../electron/engine/crawlStore";
import { TEST_CONFIG } from "./engineHelpers";

const scope = { isInternal: (u: string) => u.startsWith("http://site/") } as never;
const item: QueuedUrl = { id: 1, url: "http://site/", depth: 0, internal: true };
const types = (o: Partial<FetchTypes> = {}): FetchTypes => ({ ...DEFAULT_FETCH_TYPES, extensions: [], ...o });
const cfg = (fetchTypes: FetchTypes, o: Partial<CrawlConfig> = {}): CrawlConfig => ({ ...TEST_CONFIG, fetchTypes, ...o });

function page(links: { type: string; href: string; alt?: string | null; nofollow?: boolean }[], more: Partial<PageFacts> = {}): PageFacts {
  return {
    links: links.map((l) => ({ text: null, alt: null, nofollow: false, ...l })), canonicals: [], metaRefresh: null, metaRobots: [], ...more,
  } as unknown as PageFacts;
}
const wants = (ts: Target[]) => Object.fromEntries(ts.map((t) => [t.url, t.want]));

describe("pageTargets and file types", () => {
  it("an external image with checkExternal on but Images off is not wanted; with Images on it is", () => {
    const p = page([{ type: "img", href: "http://other/x.png" }, { type: "a", href: "http://other/page" }]);
    expect(wants(pageTargets(item, p, [], { config: cfg(types(), { checkExternal: true }), scope }))).toEqual({ "http://other/x.png": false, "http://other/page": true });
    expect(wants(pageTargets(item, p, [], { config: cfg(types({ image: true }), { checkExternal: true }), scope }))["http://other/x.png"]).toBe(true);
  });

  it("an iframe to a .pdf follows the PDF switch; an iframe to a page is wanted", () => {
    const p = page([{ type: "iframe", href: "http://site/f.pdf" }, { type: "iframe", href: "http://site/embed" }]);
    expect(wants(pageTargets(item, p, [], { config: cfg(types()), scope }))).toEqual({ "http://site/f.pdf": false, "http://site/embed": true });
    expect(wants(pageTargets(item, p, [], { config: cfg(types({ pdf: true })), scope }))["http://site/f.pdf"]).toBe(true);
  });

  it("canonical and meta refresh to a .pdf follow the PDF switch and carry a kind hint", () => {
    const p = page([], { canonicals: ["http://site/c.pdf"], metaRefresh: { url: "http://site/r.pdf", delay: 0 } } as never);
    const off = pageTargets(item, p, [], { config: cfg(types()), scope });
    expect(off.map((t) => [t.want, t.kind])).toEqual([[false, "pdf"], [false, "pdf"]]);
    expect(pageTargets(item, p, [], { config: cfg(types({ pdf: true })), scope }).map((t) => t.want)).toEqual([true, true]);
  });

  it("a wanted file type does not override nofollow", () => {
    const p = page([{ type: "a", href: "http://site/d.pdf", nofollow: true }]);
    expect(pageTargets(item, p, [], { config: cfg(types({ pdf: true })), scope })[0].want).toBe(false);
  });
});

describe("applyOutcome with a kind hint", () => {
  const outcome = (targets: Target[]): Outcome => ({
    kind: "saved", facts: {} as never, headers: [], issues: [], targets, redirectIndex: null, savesLinks: false,
  });
  const t = (want: boolean): Target => ({
    url: "http://site/a.pdf", internal: true, want, depth: 1, kind: "pdf", link: { type: 0, anchor: null, alt: null, nofollow: false },
  });

  it("marks a new unwanted target skipped with its kind, holds it, and revives it when a later link wants it", () => {
    const calls: string[] = [];
    const store = {
      enqueue: () => ({ id: 7, isNew: calls.length === 0 }),
      markSkipped: (id: number, reason: string, kind?: string) => calls.push(`skip ${id} ${reason} ${kind}`),
      revive: (id: number) => calls.push(`revive ${id}`),
      saveLinks: () => undefined, saveUrl: () => undefined, requeue: () => undefined,
    } as never;
    const held = new Set<number>();
    applyOutcome(store, item, outcome([t(false)]), held);
    expect([calls, [...held]]).toEqual([["skip 7 limit pdf"], [7]]);
    applyOutcome(store, item, outcome([t(true)]), held);
    expect([calls.at(-1), held.size]).toEqual(["revive 7", 0]);
  });
});
