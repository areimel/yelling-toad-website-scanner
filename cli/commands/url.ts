// `url <id> <address|urlId> [--links inlinks|outlinks|images]`: one URL in full, optionally with its links.
//
// BRIEF (replace the stub; keep this header up to date):
// - Args: ParsedCommand<"url">: `args.positionals.id`, `args.positionals.address` (an address, or a urls.id when it is
//   all digits); `args.flags.links` ("inlinks" | "outlinks" | "images" | undefined).
// - Open with `withCrawl(ctx, args.positionals.id, ({ record, db }) => ...)` (cli/crawlAccess.ts). Read only.
// - Finding the URL: digits -> that id. Otherwise look it up exactly: `SELECT id FROM urls WHERE url = ?` (parameter,
//   never spliced). If not found and it has no scheme, try `new URL(address, record.startUrl).href` (so `/about` works),
//   then the same with and without a trailing slash. Not found: CliError("NOT_FOUND", `No URL '<address>' in this
//   crawl`, "Search for it: yelling-toad rows <id8> --view url --search <text>"). Keep the lookup in a pure exported
//   function `findUrlId(db, startUrl, input): number | null` and test it.
// - Detail: `queryUrl(db, urlId)` from electron/features/crawl/crawlDetail.ts (UrlDetail: every field, headers, issue
//   ids, redirect chain; text already clipped). Links: `queryLinks(db, { urlId, dir, kind, offset: 0, limit: 500 })`
//   (same module) with inlinks = { dir: "in", kind: "link" }, outlinks = { dir: "out", kind: "link" },
//   images = { dir: "out", kind: "image" }; LinksPage.total may exceed the 500 listed: say so.
// - JSON result: `{ "crawlId", "url": UrlDetail, "issues": [ { id, severity, label, help } ] (from ISSUE_BY_ID,
//   shared/crawl/issues.ts, in the order UrlDetail lists them), "links"?: { "kind": "inlinks"|"outlinks"|"images",
//   "total": n, "rows": LinkRow[] } }`.
// - Human result: renderKeyValues (cli/output/table.ts) of the main fields with words from shared/crawl/labels.ts
//   (INDEX_REASON_TEXT, KIND_LABEL, FETCH_ERROR_TEXT, yesNo, EMPTY) and shared/format.ts (formatBytes, formatCount);
//   then sections "Issues" (severity coloured, label), "Redirect chain" (url and status per hop), "Headers"
//   (name: value), and the links table when asked (Address, Status, Anchor/Alt, Type via LINK_TYPE_TEXT, Nofollow).
//   Crawled text is hostile: pass every crawled string through safeText (cli/output/safeText.ts) in human mode.
// - Returns 0.
// - Tests: tests/cli/url.test.ts over a temp crawl file (tests/crawl/queryDb.ts sampleCrawlDb): by id, by full address,
//   by path, unknown (exit 3), --links inlinks.
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { CliError } from "../errors";

export async function url(_ctx: Context, _args: ParsedCommand<"url">): Promise<number> {
  throw new CliError("INTERNAL", "Not implemented yet");
}
