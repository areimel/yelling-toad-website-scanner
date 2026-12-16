import { app } from "electron";
import { REFUSED_CHROMIUM_SWITCHES, switchGuardDecision } from "./switchGuardCore";

/** A packaged build started with a remote debugging or inspect switch exits at once. True when it did (start nothing). */
export function refuseDebugSwitches(): boolean {
  if (!app.isPackaged) return false;
  const d = switchGuardDecision(process.argv.slice(1), true);
  // Second check with Chromium's own parsing, in case argv was written in a form ours does not read.
  const parsed = REFUSED_CHROMIUM_SWITCHES.find((name) => app.commandLine.hasSwitch(name));
  if (!d.refuse && !parsed) return false;
  const shown = d.refuse ? d.arg.split("=", 1)[0] : `--${parsed}`;
  console.error(`Yelling Toad does not accept ${shown} in a packaged build.`);
  app.exit(2);
  return true;
}
