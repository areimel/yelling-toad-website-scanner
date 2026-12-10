import { describe, expect, it } from "vitest";
import { countLabel, filterCrawls, validName } from "../../renderer/apps/crawls/crawlsModel";

describe("crawls model", () => {
  it("filters by name or address, ignoring case", () => {
    const list = [{ name: "Shop", startUrl: "https://a.test/" }, { name: "Blog", startUrl: "https://shop.example/" }, { name: "Docs", startUrl: "https://d.test" }];
    expect(filterCrawls(list, "shop").map((c) => c.name)).toEqual(["Shop", "Blog"]);
    expect(filterCrawls(list, "  ")).toHaveLength(3);
    expect(filterCrawls(list, "zzz")).toEqual([]);
  });

  it("counts and validates names", () => {
    expect(countLabel(1)).toBe("1 crawl");
    expect(countLabel(12)).toBe("12 crawls");
    expect(validName("  ")).toBe(false);
    expect(validName(" a ")).toBe(true);
    expect(validName("x".repeat(121))).toBe(false);
  });
});
