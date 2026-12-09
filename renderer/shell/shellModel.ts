import type { ModeSetting } from "../../shared/settings";
import type { Route } from "./router";
import type { SaveState, TitleInfo } from "./ShellContext";

/** system -> light -> dark -> system. */
export function nextMode(mode: ModeSetting): ModeSetting {
  return mode === "system" ? "light" : mode === "light" ? "dark" : "system";
}

export const SAVE_LABEL: Record<SaveState, string> = {
  saved: "Saved", saving: "Saving", unsaved: "Unsaved changes", error: "Save failed",
};

/** The tone the title block state is drawn in; "unsaved" and the plain version text are muted, then overridden by their own rule. */
export function stateTone(tone: SaveState | "plain"): "success" | "danger" | "muted" {
  return tone === "saved" ? "success" : tone === "error" ? "danger" : "muted";
}

export interface TitleBlockModel {
  name: string;
  sheet: string;
  count?: string;
  state?: { label: string; tone: SaveState | "plain" };
}

/** Pure: what the title block says on each screen. `sheet.index` is 0-based; the block shows index + 1. */
export function titleBlockModel(
  route: Route, brandName: string, appCount: number, appIndex: number, info: TitleInfo, version: string,
): TitleBlockModel {
  if (route.view === "home") {
    return { name: brandName, sheet: "Home", state: { label: `Version ${version}`, tone: "plain" } };
  }
  if (route.view === "settings") {
    return { name: brandName, sheet: "Settings", state: { label: `Version ${version}`, tone: "plain" } };
  }
  return {
    name: brandName,
    sheet: appIndex >= 0 ? `Sheet ${appIndex + 1} of ${appCount}` : "Sheet",
    count: info.count,
    state: info.saveState ? { label: SAVE_LABEL[info.saveState], tone: info.saveState } : undefined,
  };
}
