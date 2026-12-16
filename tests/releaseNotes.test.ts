import { describe, expect, it } from "vitest";
import { debFileName, findEntry, releaseNotes, releaseTitle } from "../shared/releaseNotes";

const MD = `# Changelog

## 0.2.0 - 2027-01-01

**Big one**

A summary line.

- First thing
- Second thing

## 0.1.1 - 2026-12-16

- Only bullet

## 0.1.0 - 2026-12-09
`;

describe("release notes", () => {
  it("finds a section and writes summary, bullets and the install footer", () => {
    const notes = releaseNotes(MD, "0.2.0");
    expect(notes).toContain("A summary line.");
    expect(notes).toContain("- First thing\n- Second thing");
    expect(notes).toContain("sudo apt install ./yelling-toad_0.2.0_amd64.deb");
    expect(notes).toContain("sha256sum -c SHA256SUMS");
    expect(notes).not.toContain("Only bullet");
  });

  it("does not repeat the first bullet as a summary", () => {
    const notes = releaseNotes(MD, "0.1.1");
    expect(notes.match(/Only bullet/g)).toHaveLength(1);
  });

  it("throws when the version has no section or is not a version", () => {
    expect(() => releaseNotes(MD, "9.9.9")).toThrow(/no section for version 9.9.9/);
    expect(() => releaseNotes(MD, "latest")).toThrow(/Not a version/);
    expect(findEntry(MD, "9.9.9")).toBeNull();
  });

  it("puts the headline in the title only when there is one", () => {
    expect(releaseTitle(findEntry(MD, "0.2.0")!)).toBe("Yelling Toad 0.2.0: Big one");
    expect(releaseTitle(findEntry(MD, "0.1.1")!)).toBe("Yelling Toad 0.1.1");
  });

  it("names the deb as the website does", () => {
    expect(debFileName("0.1.1")).toBe("yelling-toad_0.1.1_amd64.deb");
  });
});
