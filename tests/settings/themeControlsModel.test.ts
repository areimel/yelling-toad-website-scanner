import { describe, expect, it } from "vitest";
import { modeFromSwitch, modeFromSystemToggle, patchForVariant, selectedVariant } from "../../renderer/settings/themeControlsModel";

describe("themeControlsModel", () => {
  it("maps the dark switch to a mode", () => {
    expect(modeFromSwitch(true)).toBe("dark");
    expect(modeFromSwitch(false)).toBe("light");
  });
  it("turning follow-system off keeps the mode showing", () => {
    expect(modeFromSystemToggle(true, true)).toBe("system");
    expect(modeFromSystemToggle(false, true)).toBe("dark");
    expect(modeFromSystemToggle(false, false)).toBe("light");
  });
  it("patches the pair of the given mode", () => {
    expect(patchForVariant("light", "kraft:soft")).toEqual({ lightTheme: "kraft", lightContrast: "soft" });
    expect(patchForVariant("dark", "graphite:hard")).toEqual({ darkTheme: "graphite", darkContrast: "hard" });
  });
  it("ignores an invalid key", () => {
    expect(patchForVariant("dark", "nope:soft")).toEqual({});
    expect(patchForVariant("light", "kraft")).toEqual({});
  });
  it("reads the selected variant per mode", () => {
    const s = { lightTheme: "kraft", darkTheme: "graphite", lightContrast: "soft", darkContrast: "hard" } as const;
    expect(selectedVariant(s, "light")).toBe("kraft:soft");
    expect(selectedVariant(s, "dark")).toBe("graphite:hard");
  });
});
