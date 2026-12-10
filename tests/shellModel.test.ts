import { describe, expect, it } from "vitest";
import { nextMode, stateTone, titleBlockModel } from "../renderer/shell/shellModel";

describe("nextMode", () => {
  it("cycles system, light, dark", () => {
    expect(nextMode("system")).toBe("light");
    expect(nextMode("light")).toBe("dark");
    expect(nextMode("dark")).toBe("system");
  });
});

describe("titleBlockModel", () => {
  const app = { view: "app", appId: "notes", recordId: null } as const;
  it("says Home on home", () => {
    const m = titleBlockModel({ view: "home" }, "Brand", 8, -1, {}, "1.2.3");
    expect(m).toMatchObject({ name: "Brand", sheet: "Home" });
    expect(m.count).toBeUndefined();
    expect(m.state?.label).toBe("Version 1.2.3");
  });
  it("numbers the sheet from the registry position and carries count and save state", () => {
    const m = titleBlockModel(app, "Brand", 8, 2, { count: "12 notes", saveState: "unsaved" }, "1");
    expect(m).toMatchObject({ sheet: "Sheet 3 of 8", count: "12 notes", state: { label: "Unsaved changes", tone: "unsaved" } });
  });
  it("omits count and state when the app reports none", () => {
    const m = titleBlockModel(app, "Brand", 8, 0, {}, "1");
    expect(m.count).toBeUndefined();
    expect(m.state).toBeUndefined();
  });
  it("labels settings", () => {
    expect(titleBlockModel({ view: "settings" }, "Brand", 8, -1, {}, "1").sheet).toBe("Settings");
  });
});

describe("stateTone", () => {
  it("maps save states to the tone they are drawn in", () => {
    expect(stateTone("saved")).toBe("success");
    expect(stateTone("error")).toBe("danger");
    expect(stateTone("unsaved")).toBe("muted");
    expect(stateTone("saving")).toBe("muted");
    expect(stateTone("plain")).toBe("muted");
  });
});
