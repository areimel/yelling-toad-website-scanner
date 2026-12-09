import { describe, expect, it } from "vitest";
import { chooseBackend, parseBackend } from "../../electron/store/configCore";

describe("parseBackend", () => {
  it("accepts json and sqlite in any case", () => {
    expect(parseBackend("json")).toBe("json");
    expect(parseBackend(" SQLite ")).toBe("sqlite");
  });
  it("anything else is undefined", () => {
    for (const v of [undefined, "", "postgres", "1", "json,sqlite"]) expect(parseBackend(v), String(v)).toBeUndefined();
  });
});

describe("chooseBackend", () => {
  it("uses the override in development", () => {
    expect(chooseBackend("json", "sqlite", false)).toBe("sqlite");
    expect(chooseBackend("sqlite", "json", false)).toBe("json");
  });
  it("ignores a bad override", () => {
    expect(chooseBackend("json", "nope", false)).toBe("json");
    expect(chooseBackend("sqlite", undefined, false)).toBe("sqlite");
  });
  it("ignores the override when packaged", () => {
    expect(chooseBackend("json", "sqlite", true)).toBe("json");
    expect(chooseBackend("sqlite", "json", true)).toBe("sqlite");
  });
});
