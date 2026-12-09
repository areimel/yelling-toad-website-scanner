// The argument checks of the crawl:* channels. Kept apart from electron/ipc/crawl.ts so tests can run them without electron.
import { COLUMN_IDS } from "../../shared/crawl/columns";
import { CRAWL_MODES, LINK_KINDS, SORT_DIRS } from "../../shared/crawl/types";
import { FILTER_IDS, VIEW_IDS } from "../../shared/crawl/views";
import { v } from "./validate";

const urlId = v.int(1, Number.MAX_SAFE_INTEGER);
const offset = v.int(0, 1_000_000_000);
const limit = v.int(1, 500);

const query = {
  crawlId: v.recordId,
  view: v.oneOf(VIEW_IDS),
  filter: v.oneOf(FILTER_IDS),
  search: v.line({ max: 200 }),
  sort: v.oneOf(COLUMN_IDS),
  dir: v.oneOf(SORT_DIRS),
};

export const crawlArgs = {
  none: v.none,
  start: v.args(v.object({ url: v.string({ max: 2048 }), mode: v.oneOf(CRAWL_MODES) })),
  id: v.args(v.recordId),
  idUrl: v.args(v.recordId, urlId),
  rows: v.args(v.object({ ...query, offset, limit })),
  exportQuery: v.args(v.object(query)),
  links: v.args(v.object({ crawlId: v.recordId, urlId, dir: v.oneOf(["in", "out"] as const), kind: v.oneOf(LINK_KINDS), offset, limit })),
};
