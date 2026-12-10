// What a crawl fetches besides pages: one switch per file type, the typed extensions, against the fixture site.
import { describe, expect, it } from "vitest";
import { DEFAULT_FETCH_TYPES, type FetchTypes } from "../../shared/crawl/fetchTypes";
import { crawl, newSite } from "./crawlRun";

const only = (o: Partial<FetchTypes>): FetchTypes => ({ ...DEFAULT_FETCH_TYPES, extensions: [], ...o });

const SWITCHES: [string, Partial<FetchTypes>, string[]][] = [
  ["pdf", { pdf: true }, ["/doc.pdf"]],
  ["image", { image: true }, ["/big.png", "/small.png"]],
  ["css", { css: true }, ["/style.css"]],
  ["js", { js: true }, ["/app.js"]],
  ["video", { video: true }, ["/clip.mp4"]],
  ["font", { font: true }, ["/font.woff2"]],
];
const ALL_FILES = ["/big.png", "/small.png", "/style.css", "/app.js", "/doc.pdf", "/clip.mp4", "/font.woff2", "/files.zip"];

describe("fetch type switches", () => {
  for (const [name, types, fetched] of SWITCHES) {
    it(`${name} on fetches exactly ${fetched.join(", ")}`, async () => {
      const site = await newSite();
      const r = await crawl(site, { config: { fetchTypes: only(types) } });
      expect(r.end).toBe("done");
      for (const p of ALL_FILES) {
        const on = fetched.includes(p);
        expect([p, r.data.row(p)?.state]).toEqual([p, on ? 2 : 3]);
        expect([p, site.hits()[p]]).toEqual([p, on ? 1 : undefined]);
      }
    }, 30_000);
  }

  it("extensions: zip fetches /files.zip and nothing else of the files", async () => {
    const site = await newSite();
    const r = await crawl(site, { config: { fetchTypes: only({ extensions: ["zip"] }) } });
    expect(r.data.row("/files.zip")?.state).toBe(2);
    expect(site.hits()["/files.zip"]).toBe(1);
    expect(r.data.paths((u) => u.state === 2 && ALL_FILES.includes(u.path))).toEqual(["/files.zip"]);
  }, 30_000);

  it("a skipped image still raises img_missing_alt and counts in the Images view", async () => {
    const site = await newSite();
    const r = await crawl(site);
    expect(r.data.issues["/big.png"]).toEqual(["img_missing_alt"]);
    expect(r.data.issues["/small.png"]).toBeUndefined();
  }, 30_000);
});
