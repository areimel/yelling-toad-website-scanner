// The argument checks of the outputs:* channels. Kept apart from electron/ipc/outputs.ts so tests can run them without electron.
// Nothing here takes a path: an output is named by (crawlId, outputId).
import { OUTPUT_KINDS, SITEMAP_FORMATS, type OutputSpec, type SitemapFormat } from "../../shared/crawl/outputs";
import type { Check } from "./handle";
import { IpcArgError, v } from "./validate";

const outputId = v.oneOf(OUTPUT_KINDS);
const target = { crawlId: v.recordId, outputId };
const offset = v.int(0, 1_000_000_000);
const limit = v.int(1, 500);

/** Each id once, known ids only, at least one. */
const formats: Check<SitemapFormat[]> = (x, at) => {
  if (!Array.isArray(x) || x.length < 1 || x.length > SITEMAP_FORMATS.length) throw new IpcArgError(at, "a list of sitemap formats");
  const each = v.oneOf(SITEMAP_FORMATS);
  const list = x.map((f, i) => each(f, `${at}[${i}]`));
  if (new Set(list).size !== list.length) throw new IpcArgError(at, "a list of sitemap formats without repeats");
  return list;
};

const spec: Check<OutputSpec> = v.object({
  reportMd: v.bool, reportPdf: v.bool, sitemap: v.nullable(v.object({ formats, all: v.bool })),
});

/** An http(s) origin exactly as `new URL(...).origin` writes it: no path, user name or password. */
const origin: Check<string> = (x, at) => {
  const text = v.string({ max: 2048 })(x, at);
  let ok = false;
  try {
    const u = new URL(text);
    ok = (u.protocol === "http:" || u.protocol === "https:") && u.origin === text;
  } catch { ok = false; }
  if (!ok) throw new IpcArgError(at, "an http or https origin");
  return text;
};

/** A path inside the site: starts with "/" (a query is part of a segment). */
const path = v.string({ min: 1, max: 4096, pattern: /^\//u });

export const outputsArgs = {
  none: v.none,
  target: v.args(v.object(target)),
  make: v.args(v.object({ crawlId: v.recordId, spec })),
  origins: v.args(v.object(target)),
  tree: v.args(v.object({ ...target, origin, path })),
  rows: v.args(v.object({ ...target, offset, limit, search: v.line({ max: 200 }) })),
};
