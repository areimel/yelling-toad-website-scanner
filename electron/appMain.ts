import { app, dialog, protocol } from "electron";
import { brand } from "../shared/brand";
import { setupDevCapture } from "./devCapture";
import { deliverDeepLink, markRendererGone, registerDeepLinks } from "./features/deepLink";
import { argvLink } from "./features/deepLinkParse";
import { hasActiveCrawl, shutdownCrawls } from "./features/crawl/crawlManager";
import { checkCliCrawl, releaseAppLock, setCliGoneHandler, stopCliWatch, takeAppLock } from "./features/crawl/dataFolder";
import { reconcileCrawls } from "./features/crawl/crawlReconcile";
import { setRenderer } from "./features/crawl/crawlRender";
import { destroyRenderPool, renderWithPool } from "./features/crawl/renderPool";
import { isRenderContents, lockDownRenderContents } from "./features/crawl/renderSession";
import { pumpQueue, resumeQueue, startJobQueue, suspendQueue } from "./features/jobs/jobQueue";
import { startScheduleRunner, stopScheduleRunner } from "./features/jobs/scheduleRunner";
import { log } from "./features/logger";
import { resumeOutputs, startOutputJobs, suspendOutputs } from "./features/outputs/outputJobs";
import { APP_SCHEME_ENTRY, applyDevCsp, registerAppProtocol } from "./features/appProtocol";
import { createTray, hasTray } from "./features/tray";
import { registerIpc } from "./ipc/index";
import { buildMenu } from "./menu";
import { getBackend } from "./store/backend";
import { applySettingsToNative } from "./store/settings";
import { startUpdateCheck } from "./features/updateCheck";
import { createWindow, getWindow, handleBeforeQuit, lockDownContents, lockDownSession, showWindow } from "./window";

function shutdown(): void {
  stopScheduleRunner();
  destroyRenderPool();   // hidden render windows would otherwise keep the app alive
}

/** Last of all, once the windows are gone (will-quit) or on a signal: a page still open could save into it. */
function closeStore(): void {
  stopCliWatch();
  releaseAppLock();      // idempotent: will-quit, a signal and process exit may all get here
  getBackend().close();
}

function openMainWindow(): void {
  const w = createWindow({ canHideToTray: hasTray, onClosed: () => { markRendererGone(); suspendQueue(); void suspendOutputs(); destroyRenderPool(); void shutdownCrawls(); } });
  // Coming back to the window: pick up what the command line tool changed (cheap: a lock read and a small file).
  w.on("focus", () => checkCliCrawl(true));
  w.once("ready-to-show", () => startUpdateCheck());
}

export function startApp(): void {
  if (process.platform === "win32") app.setAppUserModelId(brand.appId);
  protocol.registerSchemesAsPrivileged([APP_SCHEME_ENTRY]); // privileged schemes: once, before ready

  process.on("uncaughtException", (e) => log.error("main", "Uncaught exception", e));
  process.on("unhandledRejection", (e) => log.error("main", "Unhandled rejection", e));

  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on("second-instance", (_e, argv) => {
      showWindow();
      const link = argvLink(argv);
      if (link) deliverDeepLink(link);
    });
    // Render windows (rendered crawls) must follow redirects and links, so they get their own lockdown.
    app.on("web-contents-created", (_e, contents) => {
      if (isRenderContents(contents)) lockDownRenderContents(contents); else lockDownContents(contents);
    });
    // The default picks the first client certificate: a crawled page never gets one.
    app.on("select-client-certificate", (e, contents, _url, _list, cb) => {
      if (contents !== null && isRenderContents(contents)) { e.preventDefault(); cb(); }
    });
    app.on("activate", () => { if (!getWindow()) { resumeQueue(); resumeOutputs(); openMainWindow(); } });                // macOS dock click
    app.on("before-quit", (e) => {
      handleBeforeQuit(e);
      if (e.defaultPrevented) return;
      suspendQueue();                               // nothing new starts once we are leaving
      void suspendOutputs();                        // a build in progress stops; what it had left stays pending for the next launch
      if (hasActiveCrawl()) {                       // pause the crawl (up to 3 s), then quit again
        e.preventDefault();
        void shutdownCrawls().finally(() => app.quit());
        return;
      }
      shutdown();
    });
    app.on("will-quit", closeStore);
    // The app stays alive without a window on macOS only. With close-to-tray the window is hidden, not closed.
    app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
    for (const sig of ["SIGINT", "SIGTERM"] as const) {
      process.on(sig, () => { suspendQueue(); void suspendOutputs(); stopScheduleRunner(); destroyRenderPool(); void shutdownCrawls().finally(() => { shutdown(); closeStore(); app.exit(0); }); });
    }
    process.on("exit", () => { releaseAppLock(); });
    registerDeepLinks(deliverDeepLink);

    void app.whenReady().then(() => {
      log.info("main", `Starting ${brand.name} ${app.getVersion()} (${process.platform}, electron ${process.versions.electron})`);
      lockDownSession();
      const dev = process.env.VITE_DEV_SERVER_URL;
      if (dev) applyDevCsp(dev); else registerAppProtocol();
      try {
        registerIpc();   // opens the store (with SQLite, the database file)
      } catch (e) {
        // A store that cannot be opened at all (permissions, a locked or unreadable database) would leave a window
        // with no handlers: say so and stop instead.
        log.error("main", "Could not open the app data", e);
        dialog.showErrorBox(`${brand.name} could not open its data`, e instanceof Error ? e.message : String(e));
        app.exit(1);
        return;
      }
      setCliGoneHandler(() => { reconcileCrawls(); pumpQueue(); });   // a CLI crawl killed hard leaves `running`: turn it into interrupted
      takeAppLock();       // after the store opened; the command line tool refuses to crawl while this is held
      reconcileCrawls();   // leaves a crawl the command line tool is running alone
      checkCliCrawl();     // a live command line crawl: watch it so the list follows its changes
      startJobQueue();     // jobs left over wait (held) for a person; then the schedules may add more
      startScheduleRunner();
      startOutputJobs();   // outputs a quit left unfinished are rebuilt; a crawl that ends makes the ones it asked for
      setRenderer(renderWithPool);
      openMainWindow();
      applySettingsToNative();
      const win = getWindow();
      if (win) setupDevCapture(win);
      createTray();
      buildMenu();
    });
  }
}
