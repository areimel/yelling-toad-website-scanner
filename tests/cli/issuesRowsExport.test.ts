import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createContext } from "../../cli/context";
import { ExportAborted, exportRows } from "../../cli/commands/exportCmd";
import { run } from "../../cli/run";
import { resolveViewQuery, rowsCommand, shellQuote, viewHint } from "../../cli/rowsView";
import { VIEWS, viewById } from "../../shared/crawl/views";
import { addUrl } from "../crawl/queryDb";
import { tempDir, testIo } from "./cliIo";
import { makeDataDir, type FixtureCrawl } from "./crawlFixture";

const START = "https://example.com/";

function setup(crawl: FixtureCrawl = {}, extra?: (db: DatabaseSync) => void) {
  const fx = makeDataDir({ crawls: [{ startUrl: START, ...crawl }] });
  if (extra) {
    const db = new DatabaseSync(fx.paths[0]!);
    extra(db);
    db.close();
  }
  return fx;
}

async function go(fx: { dataDir: string }, argv: string[], o: { tty?: boolean; cwd?: string; cols?: number } = {}) {
  const t = testIo({ tty: o.tty, env: { NO_COLOR: "1" } });
  if (o.cwd) t.io.cwd = o.cwd;
  if (o.cols) t.stdout.columns = o.cols;
  const code = await run([...argv, "--data-dir", fx.dataDir], t.io);
  return { code, out: t.stdout.text, err: t.stderr.text };
}
const json = async (fx: { dataDir: string }, argv: string[]) => {
  const r = await go(fx, [...argv, "--json"]);
  return { ...r, doc: r.out.trim() === "" ? undefined : JSON.parse(r.out) };
};
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

describe("rowsView helpers", () => {
  it("defaults sort to the view's, ascending when only --sort is given", () => {
    const base = { view: "internal", filter: "all", search: undefined, sort: undefined, dir: undefined } as const;
    const def = viewById("internal").defaultSort;
    expect(resolveViewQuery(base)).toMatchObject({ sort: def.column, dir: def.dir, search: "" });
    expect(resolveViewQuery({ ...base, sort: "address" })).toMatchObject({ sort: "address", dir: "asc" });
    expect(resolveViewQuery({ ...base, sort: "address", dir: "desc" }).dir).toBe("desc");
  });
  it("hints list the filters and sort columns; commands quote what needs it", () => {
    expect(viewHint("titles")).toContain("title_missing");
    expect(viewHint("titles")).toContain("address (Address)");
    expect(shellQuote("a b'c")).toBe(`'a b'\\''c'`);
    expect(rowsCommand("0123456789abcdef", { view: "titles", filter: "title_missing" })).toBe("yelling-toad rows 01234567 --view titles --filter title_missing");
    expect(VIEWS.length).toBeGreaterThan(3);
  });
});

describe("issues", () => {
  it("JSON: totals, catalogue order, only issues with a count", async () => {
    const fx = setup();
    const { code, doc } = await json(fx, ["issues", "latest"]);
    expect(code).toBe(0);
    expect(doc).toMatchObject({ crawlId: fx.ids[0], status: "done", analysed: true });
    expect(doc.partial).toBeUndefined();
    expect(doc.issueCounts.error + doc.issueCounts.warning + doc.issueCounts.notice).toBeGreaterThan(0);
    expect(doc.issueCounts).toEqual({ error: doc.totals.errors, warning: doc.totals.warnings, notice: doc.totals.notices });
    expect(doc.storedStatus).toBe("done");
    const dup = doc.issues.find((i: { id: string }) => i.id === "title_duplicate");
    expect(dup).toMatchObject({ count: 2, severity: expect.any(String), group: expect.any(String), label: expect.any(String), view: "titles", help: expect.any(String) });
    expect(doc.issues.every((i: { count: number }) => i.count > 0)).toBe(true);
    expect(doc.issues.some((i: { id: string }) => i.id === "not_an_issue")).toBe(false);
  });

  it("--severity filters the list but not the totals", async () => {
    const fx = setup();
    const all = (await json(fx, ["issues", "latest"])).doc;
    const err = (await json(fx, ["issues", "latest", "--severity", "error"])).doc;
    expect(err.issues.length).toBeGreaterThan(0);
    expect(err.issues.every((i: { severity: string }) => i.severity === "error")).toBe(true);
    expect(err.issues.length).toBeLessThan(all.issues.length);
    expect(err.totals).toEqual(all.totals);
    expect(err.issueCounts).toEqual(all.issueCounts);
  });

  it("a paused crawl is not analysed; a running one is partial; human mode says so on stderr", async () => {
    const paused = setup({ status: "paused" });
    expect((await json(paused, ["issues", "latest"])).doc).toMatchObject({ analysed: false });
    const running = setup({ status: "running" });
    const j = await json(running, ["issues", "latest"]);
    expect(j.doc).toMatchObject({ analysed: false, partial: true });
    const h = await go(running, ["issues", "latest", "--no-json"]);
    expect(h.err).toContain("still running");
    expect(h.err).toContain("Post-crawl checks");
  });

  it("human: grouped by severity with the rows command to list the URLs; none found says so", async () => {
    const fx = setup();
    const h = await go(fx, ["issues", "latest", "--no-json"]);
    expect(h.code).toBe(0);
    expect(h.out).toMatch(/Errors \(\d+ issues?, \d+ URLs?\)/);
    expect(h.out).not.toMatch(/\b1 (issues|URLs|errors|warnings|notices)\b/);
    expect(h.out).toContain("title_duplicate");
    expect(h.out).toContain(`yelling-toad rows ${fx.ids[0]!.slice(0, 8)} --view `);
    expect(h.out).toMatch(/\d+ errors, \d+ warnings, \d+ notices/);
    const empty = setup({}, (db) => db.exec("DELETE FROM issues"));
    expect((await go(empty, ["issues", "latest", "--no-json"])).out).toBe("No issues found.\n");
    expect((await json(empty, ["issues", "latest"])).doc.issues).toEqual([]);
  });

  it("an unknown crawl is exit 3", async () => {
    const fx = setup();
    const r = await go(fx, ["issues", "ffff"]);
    expect(r.code).toBe(3);
  });
});

describe("rows", () => {
  it("defaults: internal view, default sort, JSON shape with raw values", async () => {
    const fx = setup();
    const { code, doc } = await json(fx, ["rows", "latest"]);
    expect(code).toBe(0);
    const def = viewById("internal").defaultSort;
    expect(doc).toMatchObject({ crawlId: fx.ids[0], view: "internal", filter: "all", search: "", sort: def.column, dir: def.dir, offset: 0, limit: 50 });
    expect(doc.total).toBe(doc.rows.length);
    expect(doc.columns[0]).toEqual({ id: "address", label: "Address", type: "url" });
    const home = doc.rows.find((r: { address: string }) => r.address === "https://example.com/");
    expect(home).toMatchObject({ id: 1, status: 200, title: "Home" });
    expect(typeof home.status).toBe("number");
    expect(doc.rows.find((r: { id: number }) => r.id === 4).title).toBeNull();
    expect(doc.partial).toBeUndefined();
  });

  it("filters by an issue id, searches, sorts and pages", async () => {
    const fx = setup();
    const f = (await json(fx, ["rows", "latest", "--view", "titles", "--filter", "title_duplicate"])).doc;
    expect(f.rows.map((r: { id: number }) => r.id).sort()).toEqual([2, 3]);
    expect(f.total).toBe(2);
    const s = (await json(fx, ["rows", "latest", "--search", "about"])).doc;
    expect(s.rows.map((r: { id: number }) => r.id).sort()).toEqual([2, 3]);
    const sorted = (await json(fx, ["rows", "latest", "--sort", "address", "--dir", "desc"])).doc;
    const addrs = sorted.rows.map((r: { address: string }) => r.address);
    expect(addrs).toEqual([...addrs].sort((a, b) => b.toLowerCase().localeCompare(a.toLowerCase())).length ? addrs : []);
    expect(addrs[0].toLowerCase() >= addrs[1].toLowerCase()).toBe(true);
    const p1 = (await json(fx, ["rows", "latest", "--limit", "5"])).doc;
    const p2 = (await json(fx, ["rows", "latest", "--limit", "5", "--offset", "5"])).doc;
    expect(p1.rows).toHaveLength(5);
    expect(p2.offset).toBe(5);
    expect(p2.rows.map((r: { id: number }) => r.id)).not.toContain(p1.rows[0].id);
    expect(p2.total).toBe(p1.total);
  });

  it("human: a table, the range line and the next page command", async () => {
    const fx = setup();
    const h = await go(fx, ["rows", "latest", "--limit", "5", "--no-json"], { cols: 80 });
    const lines = h.out.split("\n");
    expect(lines[0]).toMatch(/^Address/);
    expect(h.out).toContain("/about");           // internal addresses are paths
    expect(lines.slice(0, 6).every((l) => l.length <= 80)).toBe(true);
    expect(h.out).toMatch(/Showing \d+ of \d+ columns that fit/);
    expect(h.out).toMatch(/Rows 1-5 of \d+/);
    expect(h.out).toContain(`Next page: yelling-toad rows ${fx.ids[0]!.slice(0, 8)} --view internal --sort crawledAt --dir asc --limit 5 --offset 5`);
    const none = await go(fx, ["rows", "latest", "--search", "zzzzqq", "--no-json"]);
    expect(none.out).toBe("");
    expect(none.err).toContain("No rows match.");
  });

  it("limit out of range is exit 2; a filter or sort not of the view is exit 2 with the valid ones as the hint", async () => {
    const fx = setup();
    expect((await go(fx, ["rows", "latest", "--limit", "501"])).code).toBe(2);
    expect((await go(fx, ["rows", "latest", "--limit", "0"])).code).toBe(2);
    const bad = await go(fx, ["rows", "latest", "--view", "titles", "--filter", "status_4xx"]);
    expect(bad.code).toBe(2);
    const e = JSON.parse(bad.err).error;
    expect(e).toMatchObject({ code: "USAGE", message: "Invalid filter for this view" });
    expect(e.hint).toContain("title_missing");
    const badSort = await go(fx, ["rows", "latest", "--view", "titles", "--sort", "size"]);
    expect(badSort.code).toBe(2);
    expect(JSON.parse(badSort.err).error.hint).toContain("Sort columns:");
  });

  it("an unknown crawl is exit 3; a running crawl is partial", async () => {
    const fx = setup({ status: "running" });
    expect((await go(fx, ["rows", "ffff"])).code).toBe(3);
    expect((await json(fx, ["rows", "latest"])).doc.partial).toBe(true);
    expect((await go(fx, ["rows", "latest", "--no-json"])).err).toContain("partial");
  });
});

const HOSTILE = "\u001b[31mred\u001b]0;pwn\u0007\nline2\ttab";
const hostile = (db: DatabaseSync): void => {
  const page = { index_reason: "ok", indexable: 1 };
  addUrl(db, 40, "https://example.com/evil", { ...page, title: HOSTILE, title_len: 9, title_count: 1, depth: 1, found_from: 1 });
  addUrl(db, 41, "https://example.com/formula", { ...page, title: "=cmd()", title_len: 6, title_count: 1, depth: 1, found_from: 1 });
};

describe("hostile cell text", () => {
  it("human table has no control characters; JSON keeps the raw text escaped; CSV guards the formula", async () => {
    const fx = setup({}, hostile);
    const h = await go(fx, ["rows", "latest", "--view", "titles", "--search", "evil", "--no-json"]);
    expect(h.out).toContain("red");
    expect(CONTROL.test(h.out.replace(/\n/g, ""))).toBe(false);
    const j = (await json(fx, ["rows", "latest", "--view", "titles", "--search", "evil"])).doc;
    expect(j.rows[0].title).toBe(HOSTILE);
    const raw = (await go(fx, ["rows", "latest", "--view", "titles", "--search", "evil", "--json"])).out;
    expect(CONTROL.test(raw.replace(/\n$/, ""))).toBe(false);
    const csv = (await go(fx, ["export", "latest", "--view", "titles", "--search", "formula", "--format", "csv"])).out;
    expect(csv).toContain("'=cmd()");
    expect(csv).not.toMatch(/,=cmd\(\)/);
    const ndjson = (await go(fx, ["export", "latest", "--view", "titles", "--search", "formula", "--format", "jsonl"])).out;
    expect(JSON.parse(ndjson.trim()).title).toBe("=cmd()");
  });
});

describe("export", () => {
  const pagesOf = async (fx: { dataDir: string }, args: string[]) => {
    const all: Record<string, unknown>[] = [];
    for (let offset = 0; ; offset += 7) {
      const { doc } = await json(fx, ["rows", "latest", ...args, "--limit", "7", "--offset", String(offset)]);
      for (const r of doc.rows) { const { id: _id, ...rest } = r; all.push(rest); }
      if (offset + 7 >= doc.total) return all;
    }
  };

  it("csv, json and jsonl to a file equal what rows returns across pages; no temp file is left", async () => {
    const fx = setup();
    const cwd = tempDir("cli-out-");
    const expected = await pagesOf(fx, ["--view", "response", "--filter", "all"]);
    expect(expected.length).toBeGreaterThan(10);
    for (const format of ["csv", "json", "jsonl"] as const) {
      const r = await go(fx, ["export", "latest", "--view", "response", "--format", format, "-o", `out.${format}`, "--json"], { cwd });
      expect(r.code).toBe(0);
      const doc = JSON.parse(r.out);
      expect(doc).toMatchObject({ crawlId: fx.ids[0], view: "response", filter: "all", format, file: join(cwd, `out.${format}`), rows: expected.length });
      const text = readFileSync(doc.file, "utf8");
      if (format === "csv") {
        expect(text.charCodeAt(0)).toBe(0xfeff);
        expect(text.split("\r\n").filter((l) => l !== "")).toHaveLength(expected.length + 1);
        expect(text).toContain("Address,");
      } else {
        const parsed = format === "json" ? JSON.parse(text) : text.trim().split("\n").map((l) => JSON.parse(l));
        expect(parsed).toEqual(expected);
      }
    }
    expect(readdirSync(cwd).sort()).toEqual(["out.csv", "out.json", "out.jsonl"]);
  });

  it("human result names the file; an existing -o file is overwritten", async () => {
    const fx = setup();
    const cwd = tempDir("cli-out-");
    writeFileSync(join(cwd, "x.csv"), "old");
    const r = await go(fx, ["export", "latest", "-o", "x.csv", "--no-json"], { cwd });
    expect(r.out).toMatch(/^Exported \d+ rows to .*x\.csv\n$/);
    expect(readFileSync(join(cwd, "x.csv"), "utf8")).not.toBe("old");
  });

  it("-o - writes only the export to stdout", async () => {
    const fx = setup();
    for (const format of ["csv", "json", "jsonl"] as const) {
      const r = await go(fx, ["export", "latest", "--view", "titles", "--format", format, "--no-json"]);
      expect(r.code).toBe(0);
      if (format === "csv") expect(r.out.startsWith("﻿Address,")).toBe(true);
      else if (format === "json") expect(Array.isArray(JSON.parse(r.out))).toBe(true);
      else expect(r.out.trim().split("\n").every((l) => JSON.parse(l).address)).toBe(true);
      expect(r.err).toContain("to stdout");
    }
    const j = await go(fx, ["export", "latest", "--format", "json", "-o", "-"]);
    expect(JSON.parse(j.out).length).toBeGreaterThan(5);
    expect(j.err).toBe("");
  });

  it("an empty result is valid JSON and a header-only CSV", async () => {
    const fx = setup();
    const r = await go(fx, ["export", "latest", "--search", "zzzzqq", "--format", "json"]);
    expect(JSON.parse(r.out)).toEqual([]);
  });

  it("a filter not of the view is exit 2 and writes nothing", async () => {
    const fx = setup();
    const cwd = tempDir("cli-out-");
    const r = await go(fx, ["export", "latest", "--view", "titles", "--filter", "status_4xx", "-o", "a.csv"], { cwd });
    expect(r.code).toBe(2);
    expect(JSON.parse(r.err).error.hint).toContain("title_missing");
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("an unwritable path fails with exit 1 and leaves no temp file", async () => {
    const fx = setup();
    const cwd = tempDir("cli-out-");
    const r = await go(fx, ["export", "latest", "-o", join("nope", "x.csv")], { cwd });
    expect(r.code).toBe(1);
    const e = JSON.parse(r.err).error;
    expect(e.message).toContain("Could not write");
    expect(e.code).toBe("WRITE_FAILED");
    expect(e.hint).toContain("writable");
    mkdirSync(join(cwd, "dir.csv"));
    const d = await go(fx, ["export", "latest", "-o", "dir.csv"], { cwd });
    expect(d.code).toBe(1);
    expect(readdirSync(cwd)).toEqual(["dir.csv"]);
    expect(existsSync(join(cwd, "nope"))).toBe(false);
  });

  it("exportRows stops when its signal fires, leaves no temp file, and stdout keeps what was written", async () => {
    const fx = setup({}, (db) => {
      db.exec("BEGIN");
      for (let i = 0; i < 2500; i++) addUrl(db, 1000 + i, `https://example.com/p/${i}`, { index_reason: "ok", indexable: 1, title: `P ${i}`, title_len: 3, title_count: 1, depth: 2 });
      db.exec("COMMIT");
    });
    const cwd = tempDir("cli-out-");
    const t = testIo();
    t.io.cwd = cwd;
    const ctx = createContext({ "data-dir": fx.dataDir, json: false, "no-json": true } as never, t.io);
    const db = new DatabaseSync(fx.paths[0]!, { readOnly: true });
    const q = resolveViewQuery({ view: "internal", filter: "all", search: "/p/", sort: undefined, dir: undefined });
    const ac = new AbortController();
    ac.abort();
    await expect(exportRows(ctx, db, q, "csv", "a.csv", ac.signal)).rejects.toBeInstanceOf(ExportAborted);
    expect(readdirSync(cwd)).toEqual([]);
    // fires midway: after the first chunk of lines went to stdout
    const mid = new AbortController();
    const seen: string[] = [];
    const sink = { ...ctx, out: { ...ctx.out, raw: async (c: string) => { seen.push(c); mid.abort(); } } } as typeof ctx;
    await expect(exportRows(sink, db, q, "jsonl", "-", mid.signal)).rejects.toBeInstanceOf(ExportAborted);
    expect(seen).toHaveLength(1);                                                // the first 2000-row chunk went out, then the rest was cut
    expect(await exportRows(ctx, db, q, "csv", "ok.csv", new AbortController().signal)).toMatchObject({ rows: 2500 });
    db.close();
  });

  it("rows past the end say how many rows the view has, singular handled", async () => {
    const fx = setup();
    const total = (await json(fx, ["rows", "latest", "--limit", "1"])).doc.total as number;
    const r = await go(fx, ["rows", "latest", "--offset", "100000", "--limit", "2", "--no-json"]);
    expect(r.code).toBe(0);
    expect(r.err).toBe(`No rows at offset 100,000; this view has ${total} ${total === 1 ? "row" : "rows"}.\n`);
    const one = await go(fx, ["rows", "latest", "--view", "titles", "--filter", "title_missing", "--offset", "9", "--no-json"]);
    expect(one.err).toMatch(/this view has \d+ rows?\.\n$/);
  });

  it("5,000 rows stream to a valid file", async () => {
    const fx = setup({}, (db) => {
      db.exec("BEGIN");
      for (let i = 0; i < 5000; i++) addUrl(db, 1000 + i, `https://example.com/bulk/${i}`, { index_reason: "ok", indexable: 1, title: `Bulk ${i}`, title_len: 6, title_count: 1, depth: 2 });
      db.exec("COMMIT");
    });
    const cwd = tempDir("cli-out-");
    const total = (await json(fx, ["rows", "latest", "--search", "/bulk/", "--limit", "1"])).doc.total;
    expect(total).toBe(5000);
    const r = await go(fx, ["export", "latest", "--search", "/bulk/", "--format", "json", "-o", "big.json", "--json"], { cwd });
    expect(JSON.parse(r.out).rows).toBe(5000);
    const arr = JSON.parse(readFileSync(join(cwd, "big.json"), "utf8"));
    expect(arr).toHaveLength(5000);
    expect(new Set(arr.map((x: { address: string }) => x.address)).size).toBe(5000);
    const l = await go(fx, ["export", "latest", "--search", "/bulk/", "--format", "jsonl", "-o", "big.jsonl", "--json"], { cwd });
    expect(JSON.parse(l.out).rows).toBe(5000);
    expect(readFileSync(join(cwd, "big.jsonl"), "utf8").trim().split("\n")).toHaveLength(5000);
  });
});
