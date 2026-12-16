import { describe, expect, it } from "vitest";
import { START_URL_ERRORS, parseStartUrl } from "../../shared/crawl/startUrl";

const ok = (raw: string): string => {
  const r = parseStartUrl(raw);
  if (!r.ok) throw new Error(`${raw}: ${r.error}`);
  return r.url;
};
const error = (raw: string): string => {
  const r = parseStartUrl(raw);
  if (r.ok) throw new Error(`${raw} was accepted as ${r.url}`);
  return r.error;
};

describe("parseStartUrl", () => {
  it("adds https to a bare host and normalises", () => {
    expect(ok("example.com")).toBe("https://example.com/");
    expect(ok("  Example.COM/Path?q=1#top  ")).toBe("https://example.com/Path?q=1");
  });

  it("keeps http and https", () => {
    expect(ok("http://example.com")).toBe("http://example.com/");
    expect(ok("HTTPS://example.com/a")).toBe("https://example.com/a");
  });

  it("refuses other schemes", () => {
    for (const raw of ["ftp://example.com", "file:///etc/passwd", "javascript:alert(1)", "mailto:a@b.c", "data:text/html,x"]) {
      expect(error(raw), raw).toBe(START_URL_ERRORS.scheme);
    }
  });

  it("refuses credentials", () => {
    expect(error("https://user:pw@example.com")).toBe(START_URL_ERRORS.credentials);
    expect(error("user@example.com")).toBe(START_URL_ERRORS.credentials);
  });

  it("refuses empty, whitespace and unparsable input", () => {
    expect(error("")).toBe(START_URL_ERRORS.empty);
    expect(error("   \t\n")).toBe(START_URL_ERRORS.empty);
    expect(error("http://")).toBe(START_URL_ERRORS.empty);
    expect(error("exa mple.com")).toBe(START_URL_ERRORS.empty);
  });

  it("refuses an address over 2048 characters", () => {
    expect(error(`https://example.com/${"a".repeat(2048)}`)).toBe(START_URL_ERRORS.long);
    expect(ok(`https://example.com/${"a".repeat(2000)}`).length).toBeLessThanOrEqual(2048);
  });

  it("accepts local and private hosts with ports", () => {
    expect(ok("localhost:3000")).toBe("https://localhost:3000/");
    expect(ok("http://localhost:8080/x")).toBe("http://localhost:8080/x");
    expect(ok("http://192.168.1.20:8080")).toBe("http://192.168.1.20:8080/");
    expect(ok("192.168.0.1")).toBe("https://192.168.0.1/");
  });

  it("accepts an IDN host as punycode", () => {
    expect(ok("https://bücher.de/")).toBe("https://xn--bcher-kva.de/");
  });
});

describe("parseStartUrl host:port", () => {
  it("keeps https and reads host:port, localhost and IPs", () => {
    expect(ok("127.0.0.1:34025")).toBe("https://127.0.0.1:34025/");
    expect(ok("localhost:8080")).toBe("https://localhost:8080/");
    expect(ok("192.168.1.20")).toBe("https://192.168.1.20/");
  });
});
