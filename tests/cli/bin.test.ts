import { describe, expect, it } from "vitest";
import { resolveBin } from "../../cli/bin";
import { COMMAND_TABLE } from "../../cli/commandTable";

describe("resolveBin", () => {
  it("uses the name from the environment when it is a plain command name", () => {
    expect(resolveBin("yelling-toad-cli", "yelling-toad")).toBe("yelling-toad-cli");
  });
  it("falls back when it is unset or not a plain name", () => {
    for (const bad of [undefined, "", "-x", "Yelling", "a b", "a/b", "a;rm", "a\nb", "a".repeat(42)]) {
      expect(resolveBin(bad, "yelling-toad")).toBe("yelling-toad");
    }
  });
  it("accepts the longest allowed name", () => {
    expect(resolveBin("a".repeat(41), "x")).toBe("a".repeat(41));
  });
  it("builds the help examples from the name, not a literal", () => {
    for (const def of Object.values(COMMAND_TABLE)) for (const e of def.examples) expect(e.startsWith("yelling-toad")).toBe(true);
  });
});
