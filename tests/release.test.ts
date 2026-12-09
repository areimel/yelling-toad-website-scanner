import { describe, expect, it } from "vitest";
import { brand } from "../shared/brand";
import { compareVersions, isVersion, latestReleaseApiUrl, MAX_VERSION_LEN, releaseUrl } from "../shared/release";

describe("isVersion", () => {
  it("accepts major.minor.patch with an optional prerelease", () => {
    expect(isVersion("0.1.0")).toBe(true);
    expect(isVersion("12.0.345")).toBe(true);
    expect(isVersion("1.2.3-rc.1")).toBe(true);
    expect(isVersion("1.2.3-beta-2")).toBe(true);
  });

  it("refuses everything else", () => {
    expect(isVersion(undefined)).toBe(false);
    expect(isVersion(1)).toBe(false);
    expect(isVersion(null)).toBe(false);
    expect(isVersion("")).toBe(false);
    expect(isVersion("1.2")).toBe(false);
    expect(isVersion("v1.2.3")).toBe(false);
    expect(isVersion("1.2.3 ")).toBe(false);
    expect(isVersion("1.2.3\n")).toBe(false);
    expect(isVersion("1.2.3+build")).toBe(false);
    expect(isVersion("1.2.3/../x")).toBe(false);
    expect(isVersion("1.2.3-")).toBe(false);
    expect(isVersion("1.2.3-rc_1")).toBe(false);
  });

  it("refuses a version longer than the limit", () => {
    const exact = `1.2.3-${"a".repeat(MAX_VERSION_LEN - 6)}`;
    expect(exact.length).toBe(MAX_VERSION_LEN);
    expect(isVersion(exact)).toBe(true);
    expect(isVersion(`${exact}a`)).toBe(false);
  });
});

describe("compareVersions", () => {
  it("compares major, minor and patch numerically", () => {
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.2.10", "1.2.9")).toBeGreaterThan(0);
    expect(compareVersions("1.2.3", "2.0.0")).toBeLessThan(0);
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
  });

  it("sorts a prerelease before the same version without one", () => {
    expect(compareVersions("1.0.0-rc.1", "1.0.0")).toBeLessThan(0);
    expect(compareVersions("1.0.0", "1.0.0-rc.1")).toBeGreaterThan(0);
  });

  it("compares two prereleases of one version lexically", () => {
    expect(compareVersions("1.0.0-alpha", "1.0.0-beta")).toBeLessThan(0);
    expect(compareVersions("1.0.0-rc.2", "1.0.0-rc.1")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0-rc.1", "1.0.0-rc.1")).toBe(0);
  });

  it("a prerelease of a later version is still later than an earlier release", () => {
    expect(compareVersions("1.1.0-rc.1", "1.0.9")).toBeGreaterThan(0);
  });

  it("sorts a list into order", () => {
    const list = ["0.10.0", "1.0.0", "0.9.1", "1.0.0-rc.1", "0.9.1-beta"];
    expect([...list].sort(compareVersions)).toEqual(["0.9.1-beta", "0.9.1", "0.10.0", "1.0.0-rc.1", "1.0.0"]);
  });
});

describe("releaseUrl", () => {
  it("points at the tag of the version on the source repository", () => {
    expect(releaseUrl("0.1.0")).toBe(`${brand.links.source}/releases/tag/v0.1.0`);
    expect(releaseUrl("1.2.3-rc.1")).toBe(`${brand.links.source}/releases/tag/v1.2.3-rc.1`);
  });

  it("throws on something that is not a version", () => {
    expect(() => releaseUrl("v0.1.0")).toThrow();
    expect(() => releaseUrl("0.1.0/../../x")).toThrow();
    expect(() => releaseUrl("")).toThrow();
    expect(() => releaseUrl(undefined as unknown as string)).toThrow();
  });
});

describe("latestReleaseApiUrl", () => {
  it("maps the source repository to its GitHub API latest-release address", () => {
    expect(latestReleaseApiUrl()).toBe("https://api.github.com/repos/areimel/yelling-toad-website-scanner/releases/latest");
  });
});
