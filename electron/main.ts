// Entry point: the render host (a hidden child of the CLI, see renderHost.ts) or the app. Nothing else runs here,
// so the host never takes the app's single-instance lock, store, window or protocol.
import { startApp } from "./appMain";
import { startRenderHost } from "./renderHost";
import { refuseDebugSwitches } from "./switchGuard";

// First: a refused switch must not get as far as a window, a lock or the store.
if (refuseDebugSwitches()) { /* app.exit(2) is under way */ } else if (process.argv.includes("--render-host")) startRenderHost(); else startApp();
