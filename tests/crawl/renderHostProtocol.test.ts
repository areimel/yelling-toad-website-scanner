import { describe, expect, it } from "vitest";
import { CRAWL_USER_AGENT_MAX } from "../../shared/crawl/crawlSettings";
import { MAX_HOST_CONCURRENCY, parseHostMessage, parseParentMessage } from "../../electron/features/crawl/renderHostProtocol";

const outcome = { ok: true, finalUrl: "http://a/", status: 200, html: "<p>", truncated: false, error: null };

describe("parseParentMessage", () => {
  it("accepts prepare within bounds", () => {
    expect(parseParentMessage({ t: "prepare", concurrency: 3, userAgent: "ua" })).toEqual({ t: "prepare", concurrency: 3, userAgent: "ua" });
    expect(parseParentMessage({ t: "prepare", concurrency: MAX_HOST_CONCURRENCY, userAgent: "a".repeat(CRAWL_USER_AGENT_MAX) })).not.toBeNull();
  });
  it("rejects bad prepare", () => {
    for (const c of [0, 21, 1.5, NaN, "2", null]) expect(parseParentMessage({ t: "prepare", concurrency: c, userAgent: "ua" })).toBeNull();
    expect(parseParentMessage({ t: "prepare", concurrency: 2, userAgent: "a".repeat(CRAWL_USER_AGENT_MAX + 1) })).toBeNull();
    expect(parseParentMessage({ t: "prepare", concurrency: 2, userAgent: 5 })).toBeNull();
  });
  it("accepts a render and rebuilds the request from the fields", () => {
    const m = parseParentMessage({ t: "render", id: 7, req: { url: "http://a/", timeoutMs: 100, settleMs: 5, extra: 1 } });
    expect(m).toEqual({ t: "render", id: 7, req: { t: "render", reqId: 7, url: "http://a/", timeoutMs: 100, settleMs: 5 } });
  });
  it("rejects bad renders", () => {
    const req = { url: "http://a/", timeoutMs: 1, settleMs: 1 };
    expect(parseParentMessage({ t: "render", id: -1, req })).toBeNull();
    expect(parseParentMessage({ t: "render", id: 1.5, req })).toBeNull();
    expect(parseParentMessage({ t: "render", id: 1, req: { ...req, url: 5 } })).toBeNull();
    expect(parseParentMessage({ t: "render", id: 1, req: { ...req, url: "x".repeat(2049) } })).toBeNull();
    expect(parseParentMessage({ t: "render", id: 1, req: { ...req, timeoutMs: NaN } })).toBeNull();
    expect(parseParentMessage({ t: "render", id: 1, req: null })).toBeNull();
    expect(parseParentMessage({ t: "render", id: 1 })).toBeNull();
  });
  it("rejects everything else", () => {
    for (const x of [null, undefined, 1, "x", [], {}, { t: "nope" }, { t: "ready" }]) expect(parseParentMessage(x)).toBeNull();
  });
});

describe("parseHostMessage", () => {
  it("accepts ready, error and rendered", () => {
    expect(parseHostMessage({ t: "ready", junk: 1 })).toEqual({ t: "ready" });
    expect(parseHostMessage({ t: "error", message: "boom" })).toEqual({ t: "error", message: "boom" });
    expect(parseHostMessage({ t: "rendered", id: 2, result: outcome })).toEqual({ t: "rendered", id: 2, result: outcome });
    expect(parseHostMessage({ t: "rendered", id: 2, result: { ok: false, finalUrl: null, status: null, html: null, truncated: false, error: "x" } })).not.toBeNull();
  });
  it("rejects malformed results", () => {
    expect(parseHostMessage({ t: "rendered", id: "2", result: outcome })).toBeNull();
    expect(parseHostMessage({ t: "rendered", id: 2, result: null })).toBeNull();
    expect(parseHostMessage({ t: "rendered", id: 2, result: { ...outcome, ok: "yes" } })).toBeNull();
    expect(parseHostMessage({ t: "rendered", id: 2, result: { ...outcome, html: 5 } })).toBeNull();
    expect(parseHostMessage({ t: "rendered", id: 2, result: { ...outcome, status: 99 } })).toBeNull();
    expect(parseHostMessage({ t: "rendered", id: 2, result: { ...outcome, html: null } })).toBeNull();   // ok without html
    expect(parseHostMessage({ t: "error", message: 5 })).toBeNull();
    expect(parseHostMessage({ t: "prepare" })).toBeNull();
    expect(parseHostMessage(null)).toBeNull();
  });
  it("caps the error text", () => {
    const m = parseHostMessage({ t: "error", message: "e".repeat(5000) });
    expect(m?.t === "error" && m.message.length).toBe(2000);
  });
});

describe("print messages", () => {
  it("parses a print within the cap and rejects the rest", () => {
    expect(parseParentMessage({ t: "print", id: 1, html: "x" })).toEqual({ t: "print", id: 1, html: "x" });
    expect(parseParentMessage({ t: "print", id: 1, html: "x".repeat(2_000_001) })).toBeNull();
    expect(parseParentMessage({ t: "print", id: -1, html: "x" })).toBeNull();
    expect(parseParentMessage({ t: "print", id: 1, html: 5 })).toBeNull();
  });
  it("parses printed with a pdf or an error", () => {
    expect(parseHostMessage({ t: "printed", id: 2, pdf: "JVBERg==" })).toEqual({ t: "printed", id: 2, pdf: "JVBERg==" });
    expect(parseHostMessage({ t: "printed", id: 2, error: "no" })).toEqual({ t: "printed", id: 2, error: "no" });
    expect(parseHostMessage({ t: "printed", id: 2, pdf: "x".repeat(70_000_001) })).toBeNull();
    expect(parseHostMessage({ t: "printed", id: 2 })).toBeNull();
  });
});
