import { describe, expect, it } from "vitest";
import { formatCell, formatClock, originOf, shortUrl } from "../../renderer/apps/crawler/cellFormat";
import { EMPTY as NO_VALUE } from "../../shared/crawl/labels";

const O = "https://example.com";

describe("cell format", () => {
  it("tones status codes and shows a dash for none", () => {
    expect(formatCell("status", 200, O)).toEqual({ text: "200", tone: "ok" });
    expect(formatCell("status", 301, O).tone).toBe("redirect");
    expect(formatCell("status", 404, O).tone).toBe("error");
    expect(formatCell("status", 503, O).tone).toBe("error");
    expect(formatCell("status", null, O)).toEqual({ text: NO_VALUE });
    expect(formatCell("status", 0, O).tone).toBe("error");
    expect(formatCell("status", 100, O).tone).toBeUndefined();
  });
  it("formats numbers by type", () => {
    expect(formatCell("int", 1204, O).text).toBe("1,204");
    expect(formatCell("bytes", 2048, O).text).toBe("2.0 KB");
    expect(formatCell("ms", 123, O).text).toBe("123 ms");
    expect(formatCell("bool", 1, O).text).toBe("Yes");
    expect(formatCell("bool", 0, O).text).toBe("No");
    expect(formatCell("bool", null, O).text).toBe(NO_VALUE);
    expect(formatCell("int", null, O).text).toBe(NO_VALUE);
  });
  it("leaves missing text and addresses blank", () => {
    expect(formatCell("text", null, O).text).toBe("");
    expect(formatCell("url", null, O).text).toBe("");
  });
  it("shows internal addresses as paths and keeps the full one in the title", () => {
    expect(formatCell("url", "https://example.com/about?x=1", O)).toEqual({ text: "/about?x=1", title: "https://example.com/about?x=1" });
    expect(formatCell("url", "https://example.com", O).text).toBe("/");
    expect(formatCell("url", "https://other.com/a", O)).toEqual({ text: "https://other.com/a" });
    expect(formatCell("url", "https://example.com.evil.io/a", O).text).toBe("https://example.com.evil.io/a");
    expect(formatCell("url", "http://example.com/a", O).text).toBe("http://example.com/a");
  });
  it("shortens an address with a query but no path", () => {
    expect(shortUrl("https://example.com?a=1", O)).toBe("/?a=1");
    expect(shortUrl("https://example.com/x", null)).toBe("https://example.com/x");
  });
  it("reads the origin of a start address", () => {
    expect(originOf("http://127.0.0.1:8080/start")).toBe("http://127.0.0.1:8080");
    expect(originOf("nonsense")).toBeNull();
    expect(originOf("ftp://x.com")).toBeNull();
  });
  it("prints enum tokens as words and a time as a local clock", () => {
    expect(formatCell("enum", "blocked_robots", O, "indexReason").text).toBe("Blocked by robots");
    expect(formatCell("enum", "client_error", O, "indexReason").text).toBe("Client error");
    expect(formatCell("enum", "js", O, "kind").text).toBe("JavaScript");
    expect(formatCell("enum", "blocked_robots", O).text).toBe("blocked robots");
    expect(formatClock(Date.now())).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(formatCell("time", 0, O).text).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });
});
