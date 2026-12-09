import { describe, expect, it } from "vitest";
import { hostKey, kindFromContentType, makeScope, normalizeUrl, urlShape } from "../../electron/engine/urlNorm";

describe("normalizeUrl", () => {
  const base = "https://Example.com/a/b/page.html?x=1";
  const cases: [string, string | undefined, string | null][] = [
    ["https://Example.COM", undefined, "https://example.com/"],
    ["https://example.com:443/x", undefined, "https://example.com/x"],
    ["http://example.com:80/x", undefined, "http://example.com/x"],
    ["http://example.com:8080/x", undefined, "http://example.com:8080/x"],
    ["https://example.com/x#frag", undefined, "https://example.com/x"],
    ["#frag", base, "https://example.com/a/b/page.html?x=1"],
    ["https://u:p@example.com/x", undefined, "https://example.com/x"],
    ["  \n https://example.com/x \t", undefined, "https://example.com/x"],
    ["https://exa\tmple.com/a\nb", undefined, "https://example.com/ab"],
    ["../up", base, "https://example.com/a/up"],
    ["/root", base, "https://example.com/root"],
    ["//cdn.example.com/x.js", base, "https://cdn.example.com/x.js"],
    ["?q=2", base, "https://example.com/a/b/page.html?q=2"],
    ["https://example.com/a/?b=2&a=1", undefined, "https://example.com/a/?b=2&a=1"],
    ["https://example.com/a//b/", undefined, "https://example.com/a//b/"],
    ["https://example.com?x=1", undefined, "https://example.com/?x=1"],
    ["mailto:a@b.com", base, null],
    ["tel:+123", base, null],
    ["javascript:void(0)", base, null],
    ["data:text/html,hi", base, null],
    ["blob:https://example.com/id", base, null],
    ["about:blank", base, null],
    ["ftp://example.com/x", base, null],
    ["", base, null],
    ["   ", base, null],
    ["relative/only", undefined, null],
    ["http://", undefined, null],
    ["https://exa mple.com/", undefined, null],
  ];
  it.each(cases)("%j (base %j) -> %j", (raw, b, expected) => {
    expect(normalizeUrl(raw, b)).toBe(expected);
  });

  it("rejects URLs over 2048 characters", () => {
    expect(normalizeUrl("https://example.com/" + "a".repeat(2000))).not.toBeNull();
    expect(normalizeUrl("https://example.com/" + "a".repeat(2040))).toBeNull();
  });
});

describe("hostKey", () => {
  it.each([
    ["https://example.com/x", "example.com"],
    ["https://example.com:443/x", "example.com"],
    ["http://127.0.0.1:3000/", "127.0.0.1:3000"],
    ["not a url", ""],
  ])("%s -> %s", (url, expected) => expect(hostKey(url)).toBe(expected));
});

describe("makeScope", () => {
  it("treats www and bare host as one site, both directions", () => {
    const a = makeScope("https://example.com/", false);
    expect(a.isInternal("https://www.example.com/x")).toBe(true);
    const b = makeScope("https://www.example.com/", false);
    expect(b.isInternal("https://example.com/x")).toBe(true);
    expect(b.isInternal("http://www.example.com/x")).toBe(true);
  });
  it("separates ports and other hosts", () => {
    const s = makeScope("http://127.0.0.1:3000/", false);
    expect(s.startHost).toBe("127.0.0.1:3000");
    expect(s.isInternal("http://127.0.0.1:3000/a")).toBe(true);
    expect(s.isInternal("http://127.0.0.1:3001/a")).toBe(false);
    expect(s.isInternal("http://localhost:3000/a")).toBe(false);
    expect(s.isInternal("garbage")).toBe(false);
  });
  it("excludes subdomains unless asked", () => {
    expect(makeScope("https://example.com/", false).isInternal("https://blog.example.com/")).toBe(false);
    const s = makeScope("https://www.example.com/", true);
    expect(s.isInternal("https://blog.example.com/")).toBe(true);
    expect(s.isInternal("https://a.b.example.com/")).toBe(true);
    expect(s.isInternal("https://notexample.com/")).toBe(false);
    expect(s.isInternal("https://example.com.evil.net/")).toBe(false);
  });
  it("reports the start scheme", () => {
    expect(makeScope("https://example.com/", false).startIsHttps).toBe(true);
    expect(makeScope("http://example.com/", false).startIsHttps).toBe(false);
  });
});

describe("urlShape", () => {
  it("judges uppercase and underscore on the path only", () => {
    expect(urlShape("https://example.com/Page")).toMatchObject({ hasUppercase: true, hasUnderscore: false });
    expect(urlShape("https://example.com/a_b")).toMatchObject({ hasUppercase: false, hasUnderscore: true });
    expect(urlShape("https://Example.com/a?Q=A_B")).toMatchObject({ hasUppercase: false, hasUnderscore: false, hasParams: true });
    expect(urlShape("https://example.com/a%2Fb")).toMatchObject({ hasUppercase: false });
  });
  it("reports scheme, length and params", () => {
    const s = urlShape("http://example.com/a?");
    expect(s.isHttp).toBe(true);
    expect(s.hasParams).toBe(false);
    expect(s.urlLength).toBe("http://example.com/a?".length);
    expect(urlShape("https://example.com/a?x=1").isHttp).toBe(false);
  });
});

describe("kindFromContentType", () => {
  const cases: [string | null, string, string][] = [
    ["text/html; charset=utf-8", "https://e.com/x.png", "html"],
    ["application/xhtml+xml", "https://e.com/", "html"],
    ["TEXT/CSS", "https://e.com/", "css"],
    ["text/javascript", "https://e.com/", "js"],
    ["application/javascript", "https://e.com/", "js"],
    ["application/x-javascript", "https://e.com/", "js"],
    ["image/svg+xml", "https://e.com/", "image"],
    ["image/webp", "https://e.com/", "image"],
    ["application/pdf", "https://e.com/", "pdf"],
    ["application/json", "https://e.com/x.html", "other"],
    [null, "https://e.com/a/style.CSS?v=1", "css"],
    [null, "https://e.com/app.mjs", "js"],
    [null, "https://e.com/p.jpeg", "image"],
    [null, "https://e.com/doc.pdf", "pdf"],
    [null, "https://e.com/index.html", "html"],
    [null, "https://e.com/dir.d/file", "other"],
    [null, "https://e.com/", "other"],
    ["", "https://e.com/x.pdf", "pdf"],
    ["application/octet-stream", "https://e.com/x.pdf", "pdf"],
  ];
  it.each(cases)("%s %s -> %s", (ct, url, kind) => expect(kindFromContentType(ct, url)).toBe(kind));
});
