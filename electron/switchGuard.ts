import { app } from "electron";
import { switchGuardDecision } from "./switchGuardCore";

/** A packaged build started with a remote debugging or inspect switch exits at once. True when it did (start nothing). */
export function refuseDebugSwitches(): boolean {
  const d = switchGuardDecision(process.argv.slice(1), app.isPackaged);
  if (!d.refuse) return false;
  console.error(`Yelling Toad does not accept ${d.arg.split("=", 1)[0]} in a packaged build.`);
  app.exit(2);
  return true;
}
