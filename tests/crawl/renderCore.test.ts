import { describe, expect, it } from "vitest";
import {
  ANSWER_MARGIN_MS, HTML_CAP, READ_GRACE_MS, RECYCLE_AFTER, WORKER_SLACK_MS, buildOutcome, failure, httpStatus,
  isAllowedNavigation, isAllowedRequestUrl, isFatalLoadFailure, poolSize, renderBudget, shapeHtml, shouldRecycle,
  MAX_SETTLE_MS, MAX_TIMEOUT_MS, sanitizeRenderRequest,
} from "../../electron/features/crawl/renderCore";

describe("scheme checks", () => {
  it("lets requests use http, https, data and blob only", () => {
    for (const u of ["http://a.test/", "HTTPS://a.test/x", "data:text/plain,hi", "blob:https://a.test/1234"]) expect(isAllowedRequestUrl(u)).toBe(true);
    for (const u of ["file:///etc/passwd", "ftp://a.test/", "ws://a.test/", "javascript:alert(1)", "chrome://gpu", "yelling-toad-app://renderer/", "", "no-scheme"]) {
      expect(isAllowedRequestUrl(u)).toBe(false);
    }
  });
  it("lets navigations go to http and https only", () => {
    expect(isAllowedNavigation("https://a.test/")).toBe(true);
    expect(isAllowedNavigation("http://a.test/")).toBe(true);
    expect(isAllowedNavigation("data:text/html,x")).toBe(false);
    expect(isAllowedNavigation("file:///x")).toBe(false);
    expect(isAllowedNavigation("about:blank")).toBe(false);
  });
});

describe("pool size and recycling", () => {
  it("is 1 to 2 windows", () => {
    expect(poolSize(1)).toBe(1);
    expect(poolSize(2)).toBe(2);
    expect(poolSize(20)).toBe(2);
    expect(poolSize(0)).toBe(1);
    expect(poolSize(Number.NaN)).toBe(1);
  });
  it("replaces a window after RECYCLE_AFTER renders or when broken", () => {
    expect(shouldRecycle({ renders: RECYCLE_AFTER - 1, broken: false })).toBe(false);
    expect(shouldRecycle({ renders: RECYCLE_AFTER, broken: false })).toBe(true);
    expect(shouldRecycle({ renders: 1, broken: true })).toBe(true);
  });
});

describe("renderBudget", () => {
  it("gives a fresh request its own timeout plus settle time", () => {
    expect(renderBudget({ now: 0, arrivedAt: 0, timeoutMs: 20_000, settleMs: 2_000 })).toBe(22_000);
  });
  it("cuts a request that waited so the answer beats the worker's deadline", () => {
    const waited = 12_000;
    const b = renderBudget({ now: waited, arrivedAt: 0, timeoutMs: 20_000, settleMs: 2_000 });
    expect(b).toBe(22_000 + WORKER_SLACK_MS - ANSWER_MARGIN_MS - READ_GRACE_MS - waited);
    expect(waited + (b as number) + READ_GRACE_MS).toBeLessThan(22_000 + WORKER_SLACK_MS);
  });
  it("refuses a request that waited too long", () => {
    expect(renderBudget({ now: 30_000, arrivedAt: 0, timeoutMs: 20_000, settleMs: 2_000 })).toBeNull();
  });
});

describe("httpStatus", () => {
  it("keeps real statuses and drops Electron's placeholders", () => {
    expect(httpStatus(200)).toBe(200);
    expect(httpStatus(404)).toBe(404);
    expect(httpStatus(-1)).toBeNull();
    expect(httpStatus(0)).toBeNull();
    expect(httpStatus(200.5)).toBeNull();
    expect(httpStatus("200")).toBeNull();
  });
});

describe("shapeHtml and buildOutcome", () => {
  it("accepts only a non-empty string", () => {
    expect(shapeHtml(null)).toEqual({ html: null, truncated: false });
    expect(shapeHtml({ toString: () => "<html>" })).toEqual({ html: null, truncated: false });
    expect(shapeHtml("")).toEqual({ html: null, truncated: false });
    expect(shapeHtml("<html></html>")).toEqual({ html: "<html></html>", truncated: false });
  });
  it("caps the HTML and marks it truncated at the cap", () => {
    const big = "x".repeat(HTML_CAP + 10);
    const r = shapeHtml(big);
    expect(r.html?.length).toBe(HTML_CAP);
    expect(r.truncated).toBe(true);
    expect(shapeHtml("y".repeat(HTML_CAP)).truncated).toBe(true);
  });
  it("returns read HTML even after a timeout", () => {
    const o = buildOutcome({ html: "<html>a</html>", finalUrl: "https://a.test/x", status: 200, error: "Timed out" });
    expect(o).toEqual({ ok: true, finalUrl: "https://a.test/x", status: 200, html: "<html>a</html>", truncated: false, error: null });
  });
  it("fails with the given error when nothing was read", () => {
    expect(buildOutcome({ html: null, finalUrl: "https://a.test/", status: 200, error: "Timed out" }))
      .toEqual({ ok: false, finalUrl: "https://a.test/", status: 200, html: null, truncated: false, error: "Timed out" });
    expect(buildOutcome({ html: 42, finalUrl: null, status: null, error: null }).error).toBe("The page could not be read");
  });
  it("drops a final URL that is not http(s)", () => {
    expect(buildOutcome({ html: "<p>", finalUrl: "about:blank", status: null, error: null }).finalUrl).toBeNull();
  });
  it("caps error text", () => {
    expect(failure("e".repeat(500)).error?.length).toBe(200);
  });
});

describe("isFatalLoadFailure", () => {
  it("ends a render only for the main frame and not for ERR_ABORTED", () => {
    expect(isFatalLoadFailure(-105, true)).toBe(true);
    expect(isFatalLoadFailure(-3, true)).toBe(false);
    expect(isFatalLoadFailure(-105, false)).toBe(false);
  });
});

describe("sanitizeRenderRequest", () => {
  const req = (o: Partial<{ url: string; timeoutMs: number; settleMs: number }> = {}) => ({ t: "render" as const, reqId: 4, url: "https://a.test/", timeoutMs: 20_000, settleMs: 1000, ...o });
  it("passes a normal request through", () => {
    expect(sanitizeRenderRequest(req())).toEqual(req());
  });
  it("refuses anything that is not an http or https address", () => {
    for (const url of ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "chrome://gpu", "app://x", "", "a.test/x", `https://a.test/${"x".repeat(3000)}`]) {
      expect(sanitizeRenderRequest(req({ url })), url.slice(0, 30)).toBeNull();
    }
  });
  it("clamps the times", () => {
    expect(sanitizeRenderRequest(req({ timeoutMs: 1e9, settleMs: 1e9 }))).toMatchObject({ timeoutMs: MAX_TIMEOUT_MS, settleMs: MAX_SETTLE_MS });
    expect(sanitizeRenderRequest(req({ timeoutMs: -5, settleMs: -1 }))).toMatchObject({ timeoutMs: 0, settleMs: 0 });
  });
  it("refuses times that are not finite numbers", () => {
    expect(sanitizeRenderRequest(req({ timeoutMs: NaN }))).toBeNull();
    expect(sanitizeRenderRequest(req({ settleMs: Infinity }))).toBeNull();
  });
});
