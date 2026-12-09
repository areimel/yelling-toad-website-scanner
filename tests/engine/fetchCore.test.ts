import { describe, expect, it } from "vitest";
import { charsetOf, classifyError, decodeBody, headerPairs, mimeOf } from "../../electron/engine/fetchCore";

const bytes = (s: string, enc: "utf8" | "latin1" = "utf8") => new Uint8Array(Buffer.from(s, enc));
const withCode = (code: string, deep = false) => {
  const inner = Object.assign(new Error("inner"), { code });
  return deep ? new TypeError("fetch failed", { cause: inner }) : inner;
};

describe("classifyError", () => {
  it.each([
    ["ENOTFOUND", "dns"], ["EAI_AGAIN", "dns"], ["ECONNREFUSED", "refused"], ["ECONNRESET", "refused"],
    ["EHOSTUNREACH", "refused"], ["ENETUNREACH", "refused"], ["CERT_HAS_EXPIRED", "tls"],
    ["DEPTH_ZERO_SELF_SIGNED_CERT", "tls"], ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls"], ["ERR_TLS_CERT_ALTNAME_INVALID", "tls"],
    ["UND_ERR_CONNECT_TIMEOUT", "timeout"], ["UND_ERR_HEADERS_TIMEOUT", "timeout"], ["UND_ERR_BODY_TIMEOUT", "timeout"],
    ["SOMETHING_ELSE", "other"],
  ])("%s -> %s, found through a cause chain", (code, kind) => {
    expect(classifyError(withCode(code, true), false).kind).toBe(kind);
    expect(classifyError(withCode(code), false).kind).toBe(kind);
  });

  it("an abort is a timeout only when our timer fired", () => {
    const abort = new DOMException("aborted", "AbortError");
    expect(classifyError(abort, true).kind).toBe("timeout");
    expect(classifyError(abort, false).kind).toBe("other");
  });

  it("gives a short fixed sentence, never the raw error", () => {
    const e = new Error("secret internal text /home/user/x");
    const r = classifyError(e, false);
    expect(r).toEqual({ kind: "other", detail: "The request failed." });
    expect(classifyError(null, false).kind).toBe("other");
    expect(classifyError(undefined, false).kind).toBe("other");
  });

  it("survives a cyclic cause chain", () => {
    const a: { cause?: unknown } = {};
    a.cause = a;
    expect(classifyError(a, false).kind).toBe("other");
  });
});

describe("mimeOf", () => {
  it("lowercases and drops parameters", () => {
    expect(mimeOf("Text/HTML; charset=UTF-8")).toBe("text/html");
    expect(mimeOf(null)).toBeNull();
    expect(mimeOf("  ; x=1")).toBeNull();
  });
});

describe("charsetOf", () => {
  it("prefers the header", () => {
    expect(charsetOf("text/html; charset=iso-8859-1", bytes(`<meta charset="utf-8">`))).toBe("windows-1252");
    expect(charsetOf(`text/html; charset="UTF-8"`, bytes(""))).toBe("utf-8");
  });
  it("then a byte-order mark", () => {
    expect(charsetOf("text/html", new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe("utf-8");
    expect(charsetOf(null, new Uint8Array([0xff, 0xfe, 0x41, 0]))).toBe("utf-16le");
  });
  it("then a meta charset or http-equiv", () => {
    expect(charsetOf("text/html", bytes(`<html><head><meta charset=windows-1252>`))).toBe("windows-1252");
    expect(charsetOf(null, bytes(`<meta http-equiv="Content-Type" content="text/html; charset=ISO-8859-2">`))).toBe("iso-8859-2");
  });
  it("falls back to utf-8 for nothing or an unknown label", () => {
    expect(charsetOf(null, bytes("<p>x</p>"))).toBe("utf-8");
    expect(charsetOf("text/html; charset=nope-9", bytes(""))).toBe("utf-8");
    expect(charsetOf(null, bytes(`<meta charset="nope-9">`))).toBe("utf-8");
  });
  it("ignores a declaration past 2048 bytes", () => {
    expect(charsetOf(null, bytes(" ".repeat(2100) + `<meta charset="windows-1252">`))).toBe("utf-8");
  });
});

describe("decodeBody", () => {
  it("decodes latin-1 and utf-8", () => {
    expect(decodeBody(bytes("<title>Café</title>", "latin1"), "text/html; charset=iso-8859-1")).toBe("<title>Café</title>");
    expect(decodeBody(bytes(`<meta charset="windows-1252"><b>é</b>`, "latin1"), "text/html")).toContain("é");
    expect(decodeBody(bytes("<b>é</b>"), null)).toBe("<b>é</b>");
  });
  it("never throws on bad bytes", () => {
    expect(() => decodeBody(new Uint8Array([0xff, 0xfe, 0xfd]), "text/html")).not.toThrow();
  });
});

describe("headerPairs", () => {
  it("lowercases, keeps set-cookie lines apart and caps count and size", () => {
    const h = new Headers({ "Content-Type": "text/html", "X-Long": "a".repeat(9000) });
    h.append("set-cookie", "a=1");
    h.append("set-cookie", "b=2");
    const pairs = headerPairs(h);
    expect(pairs.filter(([k]) => k === "set-cookie").map(([, v]) => v)).toEqual(["a=1", "b=2"]);
    expect(pairs.find(([k]) => k === "x-long")?.[1].length).toBe(8192);
    expect(pairs.find(([k]) => k === "content-type")?.[1]).toBe("text/html");
    const many = new Headers();
    for (let i = 0; i < 100; i++) many.set(`x-${i}`, "v");
    expect(headerPairs(many)).toHaveLength(64);
  });
});
