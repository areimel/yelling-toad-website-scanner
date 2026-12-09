import { describe, expect, it } from "vitest";
import { clamp, effectiveMax, sizeFromKey, sizeFromPointer } from "../../renderer/components/common/splitModel";

describe("clamp", () => {
  it("limits to the range", () => {
    expect(clamp(5, 10, 100)).toBe(10);
    expect(clamp(500, 10, 100)).toBe(100);
    expect(clamp(50, 10, 100)).toBe(50);
  });
  it("min wins when max is below it, and NaN gives min", () => {
    expect(clamp(50, 80, 20)).toBe(80);
    expect(clamp(Number.NaN, 10, 100)).toBe(10);
  });
});

describe("effectiveMax", () => {
  it("uses the given max when it fits", () => expect(effectiveMax(300, 1000, 80)).toBe(300));
  it("caps a max that would crush the other pane", () => expect(effectiveMax(990, 1000, 80)).toBe(920));
  it("leaves room for the other pane without a max", () => expect(effectiveMax(undefined, 1000, 80)).toBe(920));
  it("never drops below min", () => expect(effectiveMax(undefined, 100, 80)).toBe(80));
  it("is unbounded before the container is measured", () => expect(effectiveMax(undefined, 0, 80)).toBe(Infinity));
});

describe("sizeFromPointer", () => {
  const base = { origin: 100, length: 800, min: 100, max: 600 };
  it("fixed start measures from the origin", () => {
    expect(sizeFromPointer({ ...base, fixed: "start", pointer: 400 })).toBe(300);
  });
  it("fixed end measures from the far edge", () => {
    expect(sizeFromPointer({ ...base, fixed: "end", pointer: 700 })).toBe(200);
  });
  it("clamps both ways", () => {
    expect(sizeFromPointer({ ...base, fixed: "start", pointer: 100 })).toBe(100);
    expect(sizeFromPointer({ ...base, fixed: "start", pointer: 5000 })).toBe(600);
    expect(sizeFromPointer({ ...base, fixed: "end", pointer: 0 })).toBe(600);
  });
});

describe("sizeFromKey", () => {
  const base = { orientation: "row" as const, fixed: "start" as const, size: 200, min: 100, max: 400 };
  it("steps 16, or 64 with shift", () => {
    expect(sizeFromKey({ ...base, key: "ArrowRight" })).toBe(216);
    expect(sizeFromKey({ ...base, key: "ArrowLeft", shift: true })).toBe(136);
  });
  it("flips direction when the end pane is fixed", () => {
    expect(sizeFromKey({ ...base, fixed: "end", key: "ArrowRight" })).toBe(184);
    expect(sizeFromKey({ ...base, fixed: "end", key: "ArrowLeft" })).toBe(216);
  });
  it("uses up and down in a column", () => {
    expect(sizeFromKey({ ...base, orientation: "column", key: "ArrowDown" })).toBe(216);
    expect(sizeFromKey({ ...base, orientation: "column", key: "ArrowRight" })).toBeNull();
  });
  it("Home and End go to the limits; others are ignored", () => {
    expect(sizeFromKey({ ...base, key: "Home" })).toBe(100);
    expect(sizeFromKey({ ...base, key: "End" })).toBe(400);
    expect(sizeFromKey({ ...base, key: "a" })).toBeNull();
  });
  it("clamps at the limits", () => {
    expect(sizeFromKey({ ...base, size: 395, key: "ArrowRight" })).toBe(400);
  });
});
