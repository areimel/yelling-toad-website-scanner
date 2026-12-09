import { describe, expect, it } from "vitest";
import { CRAWL_STATUSES } from "../../shared/crawl/status";
import { INDEX_REASONS, LINK_TYPE_NAMES, RESOURCE_KINDS, FETCH_ERROR_KINDS } from "../../shared/crawl/facts";
import {
  EMPTY, FETCH_ERROR_TEXT, INDEX_REASON_LABEL, INDEX_REASON_TEXT, KIND_LABEL, LINK_TYPE_TEXT, crawlStatusLabel, crawlStatusTone, enumLabel,
  httpTone, yesNo,
} from "../../shared/crawl/labels";

describe("crawl status", () => {
  it("has a one-word label and a tone for every status", () => {
    for (const s of CRAWL_STATUSES) expect(crawlStatusLabel(s)).toMatch(/^[A-Z][a-z]+$/);
    expect(crawlStatusTone("running")).toBe("accent");
    expect(crawlStatusTone("analysing")).toBe("accent");
    expect(crawlStatusTone("done")).toBe("success");
    expect(crawlStatusTone("failed")).toBe("danger");
    for (const s of ["paused", "stopped", "interrupted"] as const) expect(crawlStatusTone(s)).toBe("muted");
  });
});

describe("httpTone", () => {
  it("tones by class, with no response an error", () => {
    expect(httpTone(200)).toBe("ok");
    expect(httpTone(301)).toBe("redirect");
    expect(httpTone(404)).toBe("error");
    expect(httpTone(503)).toBe("error");
    expect(httpTone(0)).toBe("error");
    expect(httpTone(null)).toBe("none");
    expect(httpTone("x")).toBe("none");
    expect(httpTone(100)).toBe("none");
  });
});

describe("enum words", () => {
  it("covers every value of every enum", () => {
    for (const r of INDEX_REASONS) { expect(INDEX_REASON_LABEL[r]).toBeTruthy(); expect(INDEX_REASON_TEXT[r]).toBeTruthy(); }
    for (const k of RESOURCE_KINDS) expect(KIND_LABEL[k]).toBeTruthy();
    for (const e of FETCH_ERROR_KINDS) expect(FETCH_ERROR_TEXT[e]).toBeTruthy();
    for (const t of LINK_TYPE_NAMES) expect(LINK_TYPE_TEXT[t]).toBeTruthy();
  });
  it("labels enum columns, and falls back to spaced words", () => {
    expect(enumLabel("indexReason", "client_error")).toBe("Client error");
    expect(enumLabel("kind", "js")).toBe("JavaScript");
    expect(enumLabel("error", "too-large")).toBe("Page too large");
    expect(enumLabel("other", "some_token")).toBe("some token");
    expect(enumLabel(undefined, "blocked_robots")).toBe("blocked robots");
  });
  it("says yes, no or a dash", () => {
    expect(yesNo(true)).toBe("Yes");
    expect(yesNo(1)).toBe("Yes");
    expect(yesNo(0)).toBe("No");
    expect(yesNo(null)).toBe(EMPTY);
  });
});
