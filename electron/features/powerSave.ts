import { powerSaveBlocker } from "electron";

type Kind = "prevent-display-sleep" | "prevent-app-suspension";
const ids = new Map<Kind, number>();

/** One blocker per kind. The default keeps the display awake; a crawl uses "prevent-app-suspension" (the screen may sleep, the app keeps running). */
export function setPreventSleep(on: boolean, kind: Kind = "prevent-display-sleep"): void {
  const id = ids.get(kind);
  if (on && id === undefined) ids.set(kind, powerSaveBlocker.start(kind));
  if (!on && id !== undefined) {
    powerSaveBlocker.stop(id);
    ids.delete(kind);
  }
}
