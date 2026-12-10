import { describe, expect, it } from "vitest";
import { clamp, durationLabel, formatBytes, formatCount, formatTime, isoDateLabel } from "../shared/format";
import { snapToStep, stepDecimals } from "../renderer/utils/step";

describe("formatTime", () => {
  it("formats minutes and hours", () => {
    expect(formatTime(65)).toBe("1:05");
    expect(formatTime(3725)).toBe("1:02:05");
  });
  it("treats invalid input as zero", () => {
    expect(formatTime(NaN)).toBe("0:00");
    expect(formatTime(-5)).toBe("0:00");
  });
});

describe("formatBytes", () => {
  it("scales units", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
  });
});

describe("clamp", () => {
  it("limits to the range", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
  });
  it("keeps values inside the range and at the bounds", () => {
    expect(clamp(2, 0, 3)).toBe(2);
    expect(clamp(0, 0, 3)).toBe(0);
    expect(clamp(3, 0, 3)).toBe(3);
  });
});

describe("durationLabel", () => {
  it("shows zero as seconds and pads minutes after hours", () => {
    expect(durationLabel(0)).toBe("0 s");
    expect(durationLabel(3_660_000)).toBe("1 h 01 min");
  });
  it("handles large spans", () => {
    expect(durationLabel(100 * 3_600_000)).toBe("100 h 00 min");
  });
  it("returns an em dash for an unknown or non-finite span", () => {
    expect(durationLabel(Infinity)).toBe("—");
    expect(durationLabel(NaN)).toBe("—");
  });
});

describe("formatTime edges", () => {
  it("rounds down and pads", () => {
    expect(formatTime(59.9)).toBe("0:59");
    expect(formatTime(3600)).toBe("1:00:00");
    expect(formatTime(Infinity)).toBe("0:00");
  });
});

describe("formatBytes edges", () => {
  it("steps up through the units and drops decimals from 100", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatBytes(150 * 1024 * 1024)).toBe("150 MB");
    expect(formatBytes(5 * 1024 ** 4)).toBe("5.0 TB");
  });
});

describe("snapToStep", () => {
  it("snaps to the grid without float noise and clamps", () => {
    expect(snapToStep(0.34, 0, 1, 0.1)).toBe(0.3);
    expect(snapToStep(7, 0, 5, 1)).toBe(5);
    expect(snapToStep(0.26, 0.1, 1, 0.05)).toBe(0.25);
  });
  it("counts decimals of a step", () => {
    expect(stepDecimals(1)).toBe(0);
    expect(stepDecimals(0.005)).toBe(3);
  });
});

describe("formatCount", () => {
  it("groups thousands and rounds", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1204)).toBe("1,204");
    expect(formatCount(1234567.4)).toBe("1,234,567");
  });
  it("rounds half up and keeps large values grouped", () => {
    expect(formatCount(1234.5)).toBe("1,235");
    expect(formatCount(9_876_543_210)).toBe("9,876,543,210");
  });
});

describe("isoDateLabel", () => {
  it("writes an ISO date as day, short month and year", () => {
    expect(isoDateLabel("2026-12-09")).toBe("9 Dec 2026");
    expect(isoDateLabel(" 2025-01-31 ")).toBe("31 Jan 2025");
  });
  it("returns anything else unchanged", () => {
    expect(isoDateLabel("")).toBe("");
    expect(isoDateLabel("2026-13-01")).toBe("2026-13-01");
    expect(isoDateLabel("soon")).toBe("soon");
  });
});
