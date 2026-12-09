import { describe, expect, it } from "vitest";
import { plural } from "../../cli/output/plural";

describe("plural", () => {
  it("counts with the right noun form and thousands separators", () => {
    expect(plural(1, "URL")).toBe("1 URL");
    expect(plural(0, "URL")).toBe("0 URLs");
    expect(plural(1200, "issue")).toBe("1,200 issues");
    expect(plural(2, "entry", "entries")).toBe("2 entries");
  });
});
