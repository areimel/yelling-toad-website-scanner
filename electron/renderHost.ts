// The render host: Electron started by the CLI (`--render-host`, with an IPC channel) to render pages for a rendered
// crawl. It is only the render pool behind a pipe: no single-instance lock, window, tray, menu, store, IPC handlers,
// deep links or app protocol. It never shows anything and exits when its parent's channel closes. Protocol:
// features/crawl/renderHostProtocol.ts.
import { app } from "electron";
import { destroyRenderPool, prepareRenderPool, renderWithPool } from "./features/crawl/renderPool";
import { sanitizeRenderRequest, failure } from "./features/crawl/renderCore";
import { parseParentMessage, type HostToParent } from "./features/crawl/renderHostProtocol";
import { isRenderContents, lockDownRenderContents } from "./features/crawl/renderSession";
import { printPdf } from "./features/outputs/printPdf";
import { log } from "./features/logger";

export function startRenderHost(): void {
  const send = process.send?.bind(process);
  if (send === undefined) { // not started by the CLI: nothing could ever talk to it
    console.error("The render host needs an IPC channel; it is started by the command line tool.");
    app.exit(1);
    return;
  }
  const post = (m: HostToParent): void => { try { send(m); } catch { /* the parent is gone: disconnect follows */ } };

  let stopping = false;
  const stop = (code: number): void => {
    if (stopping) return;
    stopping = true;
    destroyRenderPool();   // hidden render windows would otherwise keep the process alive
    app.exit(code);
  };

  app.dock?.hide();
  // The host has no windows but the render pool's, so it must not quit when they close.
  app.on("window-all-closed", () => {});
  // The same rules the app gives render contents. Nothing else may exist here: anything that is not a render window is
  // refused (no popups, no navigation) and closed.
  app.on("web-contents-created", (_e, contents) => {
    if (isRenderContents(contents)) { lockDownRenderContents(contents); return; }
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-navigate", (e) => e.preventDefault());
    contents.close();
  });
  app.on("select-client-certificate", (e, contents, _url, _list, cb) => {
    if (contents !== null && isRenderContents(contents)) { e.preventDefault(); cb(); }
  });
  process.on("uncaughtException", (e) => log.error("render-host", "Uncaught exception", e));
  process.on("unhandledRejection", (e) => log.error("render-host", "Unhandled rejection", e));
  process.on("disconnect", () => stop(0));
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => stop(0));

  let prepared = false;
  process.on("message", (raw) => {
    const m = parseParentMessage(raw);
    if (m === null) { log.warn("render-host", "Ignored an invalid message from the parent"); return; }
    if (m.t === "prepare") {
      prepareRenderPool({ concurrency: m.concurrency, userAgent: m.userAgent });
      prepared = true;
      return;
    }
    if (m.t === "print") {   // a report to PDF: needs only the render session, not a prepared pool
      const pid = m.id;
      printPdf(m.html).then((pdf) => post({ t: "printed", id: pid, pdf: pdf.toString("base64") }), (e: unknown) => {
        post({ t: "printed", id: pid, error: e instanceof Error ? e.message : String(e) });
      });
      return;
    }
    const id = m.id;
    const req = sanitizeRenderRequest(m.req);
    if (req === null || !prepared) {
      post({ t: "rendered", id, result: failure(req === null ? "The address cannot be rendered" : "Rendering is not available") });
      return;
    }
    renderWithPool(req).then((result) => post({ t: "rendered", id, result }), (e: unknown) => {
      post({ t: "rendered", id, result: failure(e instanceof Error ? e.message : String(e)) });
    });
  });

  void app.whenReady().then(() => post({ t: "ready" }), (e: unknown) => {
    post({ t: "error", message: e instanceof Error ? e.message : String(e) });
    stop(1);
  });
}
