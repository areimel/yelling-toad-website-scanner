import { describe, expect, it } from "vitest";
import {
  ALL_FETCH_TYPES, CLASS_EXTENSIONS, DEFAULT_FETCH_TYPES, FETCH_CLASSES, MAX_EXTENSIONS, OTHER_EXTENSIONS,
  classifyTarget, cleanExtensions, droppedExtensions, formatExtensions, isFetchTypes, kindHint, kindOfExtension,
  parseExtensions, pathExtension, wantsTarget,
} from "../../shared/crawl/fetchTypes";

describe("the extension tables", () => {
  it("list each extension once, lowercase, and never a page ending", () => {
    const all = [...FETCH_CLASSES.flatMap((c) => CLASS_EXTENSIONS[c]), ...OTHER_EXTENSIONS];
    expect(new Set(all).size).toBe(all.length);
    for (const e of all) expect(e).toMatch(/^[a-z0-9]{1,10}$/);
    for (const page of ["html", "htm", "php", "asp", "aspx", "com", "app"]) expect(all).not.toContain(page);
  });
});

describe("pathExtension", () => {
  it.each([
    ["https://e.com/a/b.PDF?x=1#y", "pdf"],
    ["https://e.com/dir.d/file", ""],
    ["https://e.com/", ""],
    ["https://e.com/a.tar.gz", "gz"],
    ["https://e.com/page?file=x.png", ""],
    ["not a url/x.css?v=2", "css"],
  ])("%s -> %s", (url, ext) => expect(pathExtension(url)).toBe(ext));
});

describe("classifyTarget", () => {
  it("trusts an img, css or js link whatever the address", () => {
    expect(classifyTarget("img", "https://e.com/image.php?id=3")).toEqual({ kind: "class", cls: "image", ext: "php" });
    expect(classifyTarget("css", "https://e.com/style")).toEqual({ kind: "class", cls: "css", ext: "" });
    expect(classifyTarget("js", "https://e.com/app")).toEqual({ kind: "class", cls: "js", ext: "" });
  });

  it("goes by the extension for every other link type", () => {
    for (const type of ["a", "iframe", "canonical", "redirect", "refresh"] as const) {
      expect(classifyTarget(type, "https://e.com/doc.pdf")).toEqual({ kind: "class", cls: "pdf", ext: "pdf" });
      expect(classifyTarget(type, "https://e.com/clip.mp4").kind).toBe("class");
      expect(classifyTarget(type, "https://e.com/files.zip")).toEqual({ kind: "other", ext: "zip" });
      expect(classifyTarget(type, "https://e.com/about")).toEqual({ kind: "page", ext: "" });
      expect(classifyTarget(type, "https://e.com/index.php")).toEqual({ kind: "page", ext: "php" });
      expect(classifyTarget(type, "https://e.com/v2.0")).toEqual({ kind: "page", ext: "0" });
    }
  });
});

describe("wantsTarget", () => {
  const only = (patch: Partial<typeof DEFAULT_FETCH_TYPES>) => ({ ...DEFAULT_FETCH_TYPES, ...patch });

  it("fetches only pages by default", () => {
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "a", "https://e.com/about")).toBe(true);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "iframe", "https://e.com/embed")).toBe(true);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "img", "https://e.com/x.png")).toBe(false);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "css", "https://e.com/x.css")).toBe(false);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "js", "https://e.com/x.js")).toBe(false);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "a", "https://e.com/x.pdf")).toBe(false);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "iframe", "https://e.com/x.pdf")).toBe(false);
    expect(wantsTarget(DEFAULT_FETCH_TYPES, "redirect", "https://e.com/x.zip")).toBe(false);
  });

  it("fetches a class when it is switched on", () => {
    expect(wantsTarget(only({ image: true }), "img", "https://e.com/x")).toBe(true);
    expect(wantsTarget(only({ image: true }), "a", "https://e.com/x.png")).toBe(true);
    expect(wantsTarget(only({ image: true }), "a", "https://e.com/x.pdf")).toBe(false);
    expect(wantsTarget(only({ pdf: true }), "a", "https://e.com/x.pdf")).toBe(true);
    expect(wantsTarget(only({ video: true }), "a", "https://e.com/x.mp4")).toBe(true);
    expect(wantsTarget(only({ font: true }), "a", "https://e.com/x.woff2")).toBe(true);
  });

  it("fetches any file whose extension was typed", () => {
    const t = only({ extensions: ["zip", "png"] });
    expect(wantsTarget(t, "a", "https://e.com/x.zip")).toBe(true);
    expect(wantsTarget(t, "a", "https://e.com/x.docx")).toBe(false);
    expect(wantsTarget(t, "img", "https://e.com/x.png")).toBe(true);
    expect(wantsTarget(t, "img", "https://e.com/x.jpg")).toBe(false);
  });

  it("fetches everything a legacy crawl did", () => {
    for (const url of ["https://e.com/x.zip", "https://e.com/x.mp3", "https://e.com/x.pdf", "https://e.com/x.woff"]) {
      expect(wantsTarget(ALL_FETCH_TYPES, "a", url)).toBe(true);
    }
    expect(wantsTarget(ALL_FETCH_TYPES, "img", "https://e.com/x")).toBe(true);
  });
});

describe("kind hints", () => {
  it("names the kind of an unfetched file, and nothing for a page", () => {
    expect(kindHint("img", "https://e.com/x")).toBe("image");
    expect(kindHint("a", "https://e.com/x.pdf")).toBe("pdf");
    expect(kindHint("css", "https://e.com/x")).toBe("css");
    expect(kindHint("a", "https://e.com/x.mp4")).toBe("other");
    expect(kindHint("a", "https://e.com/x.zip")).toBe("other");
    expect(kindHint("a", "https://e.com/about")).toBeNull();
  });

  it("maps an extension to a kind only for kinds the grid knows", () => {
    expect(kindOfExtension("cjs")).toBe("js");
    expect(kindOfExtension("tif")).toBe("image");
    expect(kindOfExtension("mp4")).toBeNull();
    expect(kindOfExtension("zip")).toBeNull();
  });
});

describe("typed extensions", () => {
  it("cleans what was typed", () => {
    expect(parseExtensions(" ZIP, .docx;*.Mp3  zip ,, tar.gz, a-b, toolongextension ")).toEqual(["zip", "docx", "mp3"]);
    expect(parseExtensions("")).toEqual([]);
    expect(cleanExtensions(".ZIP,docx")).toBe("zip, docx");
    expect(formatExtensions([])).toBe("");
    expect(droppedExtensions("zip, zip, a-b, docx")).toBe(2);
    expect(droppedExtensions("zip, docx")).toBe(0);
  });

  it("keeps at most the limit and cuts hostile input", () => {
    const many = Array.from({ length: 80 }, (_, i) => `e${i}`).join(",");
    expect(parseExtensions(many)).toHaveLength(MAX_EXTENSIONS);
    expect(parseExtensions("x".repeat(5000) + ",zip")).toEqual([]);
  });
});

describe("isFetchTypes", () => {
  it("accepts the defaults and the legacy value, refuses anything else", () => {
    expect(isFetchTypes(DEFAULT_FETCH_TYPES)).toBe(true);
    expect(isFetchTypes(ALL_FETCH_TYPES)).toBe(true);
    expect(isFetchTypes(null)).toBe(false);
    expect(isFetchTypes({ ...DEFAULT_FETCH_TYPES, image: 1 })).toBe(false);
    expect(isFetchTypes({ ...DEFAULT_FETCH_TYPES, extensions: ["a b"] })).toBe(false);
    expect(isFetchTypes({ ...DEFAULT_FETCH_TYPES, extensions: "zip" })).toBe(false);
    const { font: _font, ...missing } = DEFAULT_FETCH_TYPES;
    expect(isFetchTypes(missing)).toBe(false);
  });
});
