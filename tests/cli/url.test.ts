import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { run } from "../../cli/run";
import { addressCandidates, findUrlId } from "../../cli/urlLookup";
import { sampleCrawlDb } from "../crawl/queryDb";
import { testIo } from "./cliIo";
import { makeDataDir } from "./crawlFixture";

const START = "https://example.com/";

function setup(status: "done" | "paused" = "done") {
  const fx = makeDataDir({ crawls: [{ startUrl: START, status }] });
  return { fx, dir: fx.dataDir, path: fx.paths[0]! };
}

async function go(dir: string, argv: string[], tty = false) {
  const t = testIo({ tty, env: { NO_COLOR: "1" } });
  const code = await run([...argv, "--data-dir", dir], t.io);
  return { code, out: t.stdout.text, err: t.stderr.text };
}

const json = (s: string) => JSON.parse(s);

describe("findUrlId", () => {
  const db = sampleCrawlDb();
  it("takes digits as the id and finds addresses as the engine stored them", () => {
    expect(findUrlId(db, START, "42")).toBe(42);
    expect(findUrlId(db, START, "https://example.com/about")).toBe(2);
    expect(findUrlId(db, START, "/about")).toBe(2);
    expect(findUrlId(db, START, "about")).toBe(2);
    expect(findUrlId(db, START, "/about/")).toBe(2);
    expect(findUrlId(db, START, "HTTPS://EXAMPLE.COM/about#team")).toBe(2);
    expect(findUrlId(db, START, "example.com/about")).toBe(2);
    expect(findUrlId(db, START, "https://example.com")).toBe(1);
    expect(findUrlId(db, START, "/")).toBe(1);
    expect(findUrlId(db, START, "https://other.org/ok")).toBe(21);
  });
  it("returns null for unknown or unusable input, and never splices it into SQL", () => {
    expect(findUrlId(db, START, "/nope")).toBeNull();
    expect(findUrlId(db, START, "' OR 1=1 --")).toBeNull();
    expect(findUrlId(db, START, "mailto:a@b.c")).toBeNull();
    expect(findUrlId(db, "not a url", "/about")).toBeNull();
  });
  it("lists a few candidates without duplicates", () => {
    const c = addressCandidates(START, "/about");
    expect(c).toEqual(["https://example.com/about", "https://example.com/about/"]);
  });
});

describe("url command", () => {
  it("finds by numeric id, full address, path, and a normalised address", async () => {
    const { dir } = setup();
    for (const target of ["2", "https://example.com/about", "/about", "HTTPS://EXAMPLE.COM/about#x"]) {
      const r = await go(dir, ["url", "latest", target]);
      expect(r.code).toBe(0);
      expect(json(r.out).url.id).toBe(2);
    }
  });

  it("JSON has crawlId, the detail, expanded issues and no links by default", async () => {
    const { dir, fx } = setup();
    const r = await go(dir, ["url", "latest", "4"]);
    const doc = json(r.out);
    expect(doc.crawlId).toBe(fx.ids[0]);
    expect(doc.url).toMatchObject({ id: 4, url: "https://example.com/no-title", issues: ["title_missing"] });
    expect(doc.issues).toEqual([expect.objectContaining({ id: "title_missing", severity: "error", label: "Title missing" })]);
    expect(doc).not.toHaveProperty("links");
  });

  it("unknown address and unknown url id exit 3 with a search hint; unknown crawl exits 3", async () => {
    const { dir } = setup();
    const a = await go(dir, ["url", "latest", "/nope"]);
    expect(a.code).toBe(3);
    expect(json(a.err).error).toMatchObject({ code: "NOT_FOUND" });
    expect(json(a.err).error.hint).toContain("--search");
    expect((await go(dir, ["url", "latest", "9999"])).code).toBe(3);
    expect((await go(dir, ["url", "ffffffffffffffff", "/about"])).code).toBe(3);
  });

  it("shows the redirect chain", async () => {
    const { dir } = setup();
    const doc = json((await go(dir, ["url", "latest", "/r1"])).out);
    expect(doc.url.redirectChain.map((h: { url: string }) => h.url)).toEqual(["https://example.com/r1", "https://example.com/r2", "https://example.com/final"]);
    const h = await go(dir, ["url", "latest", "/r1", "--no-json"]);
    expect(h.out).toContain("Redirect chain");
    expect(h.out).toContain("https://example.com/final");
    expect(h.out).toContain("Internal redirect (3xx)");
  });

  it("human output has the sections and the headers", async () => {
    const { dir } = setup();
    const r = await go(dir, ["url", "latest", "/", "--no-json"]);
    expect(r.code).toBe(0);
    for (const s of ["Address", "Title", "Home", "Issues", "Headers", "server: toad"]) expect(r.out).toContain(s);
    expect(json((await go(dir, ["url", "latest", "/"])).out).url.headers).toEqual([["content-type", "text/html"], ["server", "toad"]]);
  });

  it("--links lists each kind with total", async () => {
    const { dir } = setup();
    const inl = json((await go(dir, ["url", "latest", "/about", "--links", "inlinks"])).out);
    expect(inl.links).toMatchObject({ kind: "inlinks", total: 2 });
    expect(inl.links.rows.map((x: { url: string }) => x.url)).toEqual(["https://example.com/", "https://example.com/about-copy"]);
    const out = json((await go(dir, ["url", "latest", "1", "--links", "outlinks"])).out);
    expect(out.links.total).toBe(4);
    const img = json((await go(dir, ["url", "latest", "1", "--links", "images"])).out);
    expect(img.links).toMatchObject({ kind: "images", total: 1 });
    const h = await go(dir, ["url", "latest", "1", "--links", "outlinks", "--no-json"]);
    expect(h.out).toContain("Showing 1-4 of 4");
    expect(h.out).toContain("Nofollow");
  });

  it("rejects a bad --links value with exit 2, and warns that inlinks of an unanalysed crawl are incomplete", async () => {
    const { dir } = setup();
    expect((await go(dir, ["url", "latest", "1", "--links", "sideways"])).code).toBe(2);
    const p = setup("paused");
    const r = await go(p.dir, ["url", "latest", "/about", "--links", "inlinks", "--no-json"]);
    expect(r.code).toBe(0);
    expect(r.err).toContain("Inlinks are counted when a crawl ends");
    expect((await go(dir, ["url", "latest", "/about", "--links", "inlinks", "--no-json"])).err).toBe("");
  });

  it("strips control characters from hostile text in human output", async () => {
    const { dir, path } = setup();
    const db = new DatabaseSync(path);
    db.prepare("UPDATE urls SET title = ?, meta_desc = ? WHERE id = 1").run("Evil\u001b[31mTitle\u0007\u009b", "line1\nline2 ");
    db.prepare("UPDATE responses SET headers = ? WHERE url_id = 1").run(JSON.stringify([["x-evil\u001b]0;pwn", "v\u001b[2Jal\r\nue"]]));
    db.prepare("UPDATE links SET anchor = ? WHERE from_id = 1 AND to_id = 2").run("an\u001bchor");
    db.close();
    const r = await go(dir, ["url", "latest", "1", "--links", "outlinks", "--no-json"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Evil [31mTitle");
    const bad = [...r.out].filter((ch) => ch !== "\n" && /[\p{Cc}\u2028\u2029]/u.test(ch));
    expect(bad).toEqual([]);
  });
});
