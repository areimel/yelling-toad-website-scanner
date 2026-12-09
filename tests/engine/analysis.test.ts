import { describe, expect, it } from "vitest";
import { POST_RULES, runAnalysis } from "../../electron/engine/analysis";
import { POST_ISSUE_IDS } from "../../shared/crawl/issues";
import { createCrawlDb } from "./crawlDbHelpers";

const inlinks = (t: ReturnType<typeof createCrawlDb>, id: number) =>
  (t.db.prepare("SELECT inlinks FROM urls WHERE id = ?").get(id) as { inlinks: number }).inlinks;

describe("rules", () => {
  it("has a rule for every post issue", () => {
    expect(Object.keys(POST_RULES).sort()).toEqual([...POST_ISSUE_IDS].sort());
  });
  it("reports the step names in order", () => {
    const t = createCrawlDb();
    const steps: string[] = [];
    runAnalysis(t.db, { onStep: (s) => steps.push(s) });
    expect(steps).toEqual(["inlinks", ...POST_ISSUE_IDS]);
  });
  it("counts rows already there (live issues) in the total", () => {
    const t = createCrawlDb();
    const a = t.addUrl();
    t.db.prepare("INSERT INTO issues VALUES ('title_missing', ?, NULL)").run(a);
    expect(runAnalysis(t.db).issues).toBe(1);
  });
});

describe("inlinks", () => {
  it("counts distinct internal linking pages, not self links, not other link types", () => {
    const t = createCrawlDb();
    const a = t.addUrl(); const b = t.addUrl(); const c = t.addUrl();
    t.addLink(a, c); t.addLink(a, c, "a", { anchor: "again" }); // duplicate from the same page
    t.addLink(b, c, "a", { nofollow: 1 });                       // nofollow still counts
    t.addLink(c, c);                                             // self link
    t.addLink(a, b, "img"); t.addLink(a, b, "canonical");       // not anchors
    t.db.prepare("UPDATE urls SET inlinks = 9").run();           // stale counts are replaced
    runAnalysis(t.db);
    expect([inlinks(t, a), inlinks(t, b), inlinks(t, c)]).toEqual([0, 0, 2]);
  });
  it("ignores links from external rows", () => {
    const t = createCrawlDb();
    const a = t.addUrl(); const x = t.addUrl({ internal: 0, url: "https://other.test/" });
    t.addLink(x, a);
    runAnalysis(t.db);
    expect(inlinks(t, a)).toBe(0);
  });
});

describe("redirects", () => {
  const redirect = (t: ReturnType<typeof createCrawlDb>, to: number | null, extra = {}) =>
    t.addUrl({ status: 301, kind: "other", indexable: 0, redirect_to: to, ...extra });

  it("flags two hops on the first URL with the final URL as detail, not one hop", () => {
    const t = createCrawlDb();
    const end = t.addUrl({ url: "https://example.com/end" });
    const mid = redirect(t, end);
    const first = redirect(t, mid);
    const single = redirect(t, end);
    runAnalysis(t.db);
    expect(t.issueRows("redirect_chain")).toEqual([`redirect_chain:${first}:https://example.com/end`]);
    expect(single).not.toBe(first);
  });
  it("counts an uncrawled redirect target as a hop", () => {
    const t = createCrawlDb();
    const mid = redirect(t, null, { redirect_url: "https://example.com/far" });
    const first = redirect(t, mid);
    runAnalysis(t.db);
    expect(t.issueRows("redirect_chain")).toEqual([`redirect_chain:${first}:https://example.com/far`]);
  });
  it("flags every member of a loop of three, not a URL that only leads into it", () => {
    const t = createCrawlDb();
    const a = redirect(t, null, { redirect_url: "https://example.com/b" });
    const b = redirect(t, null, { redirect_url: "https://example.com/c" });
    const c = redirect(t, null, { redirect_url: "https://example.com/a" });
    const entry = redirect(t, a);
    t.db.prepare("UPDATE urls SET redirect_to = ? WHERE id = ?").run(b, a);
    t.db.prepare("UPDATE urls SET redirect_to = ? WHERE id = ?").run(c, b);
    t.db.prepare("UPDATE urls SET redirect_to = ? WHERE id = ?").run(a, c);
    runAnalysis(t.db);
    expect(t.issueRows("redirect_loop").map((r) => r.split(":")[1])).toEqual([a, b, c].map(String));
    expect(t.issueRows("redirect_loop")).not.toContain(`redirect_loop:${entry}:null`);
    expect(t.issueRows("redirect_chain")).toEqual([]);
  });
  it("flags a two-URL loop and a self redirect", () => {
    const t = createCrawlDb();
    const a = redirect(t, null); const b = redirect(t, a); const s = redirect(t, null);
    t.db.prepare("UPDATE urls SET redirect_to = ? WHERE id = ?").run(b, a);
    t.db.prepare("UPDATE urls SET redirect_to = ? WHERE id = ?").run(s, s);
    runAnalysis(t.db);
    expect(t.issueRows("redirect_loop").map((r) => r.split(":")[1])).toEqual([a, b, s].map(String));
  });
});

describe("links to broken and redirecting URLs", () => {
  it("records the first broken internal target per page; unfetched and skipped targets are fine", () => {
    const t = createCrawlDb();
    const page = t.addUrl(); const other = t.addUrl();
    const ok = t.addUrl(); const queued = t.addUrl({ state: 0, status: null });
    const skipped = t.addUrl({ state: 3, status: null });
    const gone = t.addUrl({ status: 404, url: "https://example.com/gone", kind: "html" });
    const down = t.addUrl({ status: null, error: "refused", url: "https://example.com/down" });
    t.addLink(page, ok); t.addLink(page, queued); t.addLink(page, skipped);
    t.addLink(page, down, "a", { pos: 9 }); t.addLink(page, gone, "a", { pos: 5 }); // gone is first by pos
    t.addLink(other, ok);
    runAnalysis(t.db);
    expect(t.issueRows("broken_internal_link")).toEqual([`broken_internal_link:${page}:https://example.com/gone`]);
  });
  it("needs an internal html page that is done as the linking page, and an anchor link", () => {
    const t = createCrawlDb();
    const gone = t.addUrl({ status: 500, url: "https://example.com/e" });
    const img = t.addUrl({ kind: "image" });
    t.addLink(img, gone);
    const viaImg = t.addUrl(); t.addLink(viaImg, gone, "img");
    runAnalysis(t.db);
    expect(t.issueRows("broken_internal_link")).toEqual([]);
  });
  it("splits internal from external targets", () => {
    const t = createCrawlDb();
    const page = t.addUrl();
    const ext404 = t.addUrl({ internal: 0, status: 404, url: "https://other.test/x", host: "other.test" });
    const extNoStatus = t.addUrl({ internal: 0, status: null, url: "https://other.test/y", host: "other.test" });
    const extOk = t.addUrl({ internal: 0, url: "https://other.test/ok", host: "other.test" });
    const extNotChecked = t.addUrl({ internal: 0, state: 3, status: null, url: "https://other.test/n", host: "other.test" });
    t.addLink(page, extOk); t.addLink(page, extNotChecked);
    t.addLink(page, extNoStatus, "a", { pos: 8 }); t.addLink(page, ext404, "a", { pos: 7 });
    runAnalysis(t.db);
    expect(t.issueRows("broken_external_link")).toEqual([`broken_external_link:${page}:https://other.test/x`]);
    expect(t.issueRows("broken_internal_link")).toEqual([]);
  });
  it("flags links to internal 3xx only", () => {
    const t = createCrawlDb();
    const page = t.addUrl(); const clean = t.addUrl();
    const r = t.addUrl({ status: 302, url: "https://example.com/r", kind: "other" });
    const extR = t.addUrl({ internal: 0, status: 301, url: "https://other.test/r" });
    t.addLink(clean, page); t.addLink(page, extR, "a", { pos: 1 }); t.addLink(page, r, "a", { pos: 2 });
    runAnalysis(t.db);
    expect(t.issueRows("link_to_redirect")).toEqual([`link_to_redirect:${page}:https://example.com/r`]);
  });
});

describe("duplicates", () => {
  it("flags indexable 2xx pages that share a non-empty value, with the count", () => {
    const t = createCrawlDb();
    const a = t.addUrl({ title: "Same", meta_desc: "D", h1: "H" });
    const b = t.addUrl({ title: "Same", meta_desc: "D", h1: "H" });
    const c = t.addUrl({ title: "Same", meta_desc: "D", h1: "H" });
    t.addUrl({ title: "Unique", meta_desc: "U", h1: "U" });
    t.addUrl({ title: "same", meta_desc: "d", h1: "h" });            // case differs: not equal
    t.addUrl({ title: "", meta_desc: "", h1: "" }); t.addUrl({ title: "", meta_desc: "", h1: "" });
    t.addUrl({ title: null }); t.addUrl({ title: null });
    t.addUrl({ title: "Same", indexable: 0, index_reason: "noindex" });
    t.addUrl({ title: "Same", status: 404 });
    t.addUrl({ title: "Same", internal: 0 });
    t.addUrl({ title: "Same", kind: "css" });
    runAnalysis(t.db);
    for (const [issue, ids] of [["title_duplicate", [a, b, c]], ["desc_duplicate", [a, b, c]], ["h1_duplicate", [a, b, c]]] as const)
      expect(t.issueRows(issue)).toEqual(ids.map((id) => `${issue}:${id}:3`));
  });
  it("does not flag a value that is shared only with a non-indexable page", () => {
    const t = createCrawlDb();
    t.addUrl({ title: "T" }); t.addUrl({ title: "T", indexable: 0, index_reason: "canonicalised" });
    runAnalysis(t.db);
    expect(t.issueRows("title_duplicate")).toEqual([]);
  });
});

describe("canonical_broken", () => {
  it("flags a canonical to a redirect, an error, a non-indexable page; not self, unfetched, or healthy", () => {
    const t = createCrawlDb();
    const good = t.addUrl({ url: "https://example.com/good" });
    const redir = t.addUrl({ url: "https://example.com/redir", status: 301, indexable: 0 });
    const bad = t.addUrl({ url: "https://example.com/bad", status: 404, indexable: 0 });
    const noidx = t.addUrl({ url: "https://example.com/noidx", indexable: 0, index_reason: "noindex" });
    t.addUrl({ url: "https://example.com/queued", state: 0, status: null });
    const p1 = t.addUrl({ canonical: "https://example.com/redir" });
    const p2 = t.addUrl({ canonical: "https://example.com/bad" });
    const p3 = t.addUrl({ canonical: "https://example.com/noidx" });
    t.addUrl({ canonical: "https://example.com/good" });
    t.addUrl({ canonical: "https://example.com/queued" });
    t.addUrl({ canonical: "https://example.com/not-in-crawl" });
    t.addUrl({ url: "https://example.com/me", canonical: "https://example.com/me", indexable: 0 });
    runAnalysis(t.db);
    expect(t.issueRows("canonical_broken").map((r) => r.split(":")[1])).toEqual([p1, p2, p3].map(String));
    expect([good, redir, bad, noidx].length).toBe(4);
  });
});

describe("img_missing_alt", () => {
  it("records the image URL when an img link has NULL or empty alt, detail the first such page", () => {
    const t = createCrawlDb();
    const p1 = t.addUrl({ url: "https://example.com/one" }); const p2 = t.addUrl({ url: "https://example.com/two" });
    const noAlt = t.addUrl({ kind: "image", url: "https://example.com/a.png" });
    const emptyAlt = t.addUrl({ kind: "image", url: "https://example.com/b.png" });
    const fine = t.addUrl({ kind: "image", url: "https://example.com/c.png" });
    const mixed = t.addUrl({ kind: "image", url: "https://example.com/d.png" });
    const ext = t.addUrl({ kind: "image", internal: 0, url: "https://cdn.test/e.png" });
    t.addLink(p2, noAlt, "img"); t.addLink(p1, noAlt, "img");
    t.addLink(p1, emptyAlt, "img", { alt: "" });
    t.addLink(p1, fine, "img", { alt: "a cat" });
    t.addLink(p1, mixed, "img", { alt: "ok" }); t.addLink(p2, mixed, "img", { alt: null });
    t.addLink(p1, ext, "img");
    t.addLink(p1, fine, "a");                      // an anchor to an image is not an img use
    runAnalysis(t.db);
    expect(t.issueRows("img_missing_alt")).toEqual([
      `img_missing_alt:${noAlt}:https://example.com/one`,
      `img_missing_alt:${emptyAlt}:https://example.com/one`,
      `img_missing_alt:${mixed}:https://example.com/two`,
      `img_missing_alt:${ext}:https://example.com/one`,
    ]);
  });
});

describe("idempotence", () => {
  it("gives identical rows on a second run and replaces stale post rows, keeping live ones", () => {
    const t = createCrawlDb();
    const a = t.addUrl({ title: "T" }); t.addUrl({ title: "T" });
    const gone = t.addUrl({ status: 404, url: "https://example.com/g" });
    t.addLink(a, gone);
    t.db.prepare("INSERT INTO issues VALUES ('title_missing', ?, NULL), ('broken_internal_link', 9999, 'stale')").run(a);
    const first = runAnalysis(t.db);
    const rows = t.issueRows();
    const second = runAnalysis(t.db);
    expect(second).toEqual(first);
    expect(t.issueRows()).toEqual(rows);
    expect(rows).toContain(`title_missing:${a}:null`);
    expect(rows.some((r) => r.includes("9999"))).toBe(false);
  });
});

describe("performance", () => {
  it("analyses 20k URLs and 400k links in about 3 s", () => {
    const t = createCrawlDb();
    const N = Number(process.env.YT_PERF_URLS ?? 20_000);
    const LINKS = Number(process.env.YT_PERF_LINKS ?? 400_000);
    const ins = t.db.prepare("INSERT INTO urls (url, host, internal, state, status, kind, indexable, title, meta_desc, h1, canonical, redirect_to, redirect_url, inlinks) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)");
    t.db.exec("BEGIN");
    for (let i = 1; i <= N; i++) {
      const kind = i % 10 === 0 ? "image" : "html";
      const status = i % 50 === 0 ? 404 : i % 40 === 1 ? 301 : 200;
      ins.run(`https://example.com/p${i}`, "example.com", i % 20 === 0 ? 0 : 1, 2, status, kind, status === 200 ? 1 : 0,
        `Title ${i % 5000}`, `Desc ${i % 7000}`, `H ${i % 9000}`, i % 3 === 0 ? `https://example.com/p${(i * 7) % N + 1}` : null,
        i % 40 === 1 && i + 1 <= N ? i + 1 : null, null);
    }
    const link = t.db.prepare("INSERT INTO links (from_id, to_id, type, alt, pos) VALUES (?,?,?,?,?)");
    for (let k = 0; k < LINKS; k++) {
      const from = (k % N) + 1;
      const to = ((k * 7919 + 13) % N) + 1;
      link.run(from, to, k % 8 === 0 ? 1 : 0, k % 16 === 0 ? "" : "x", k);
    }
    t.db.exec("COMMIT");
    const t0 = performance.now();
    const times: string[] = [];
    let last = t0;
    let prev = "start";
    const out = runAnalysis(t.db, { onStep: (s) => { const now = performance.now(); times.push(`${prev}=${Math.round(now - last)}ms`); last = now; prev = s; } });
    const total = performance.now() - t0;
    console.log(`analysis total ${Math.round(total)} ms, ${out.issues} issues; steps: ${times.join(" ")}`);
    expect(out.issues).toBeGreaterThan(0);
    expect(total).toBeLessThan(3000);
  });
});
