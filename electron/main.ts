// Entry point: the render host (a hidden child of the CLI, see renderHost.ts) or the app. Nothing else runs here,
// so the host never takes the app's single-instance lock, store, window or protocol.
import { startApp } from "./appMain";
import { startRenderHost } from "./renderHost";

if (process.argv.includes("--render-host")) startRenderHost(); else startApp();
