// The session and the per-contents lockdown of the hidden render windows (renderPool.ts). The session lives in
// memory only (no "persist:" prefix), grants nothing, downloads nothing and loads only http, https, data and blob.
// Its storage and cache are cleared before each rendered crawl.
import { app, session, type Session, type WebContents } from "electron";
import { log } from "../logger";
import { PAGE_GUARD_CODE, isAllowedNavigation, isAllowedRequestUrl } from "./renderCore";

const PARTITION = "crawl-render";
let ses: Session | null = null;

/** The render session, configured on first use. Only after app ready. */
export function renderSession(): Session {
  if (ses !== null) return ses;
  if (!app.isReady()) throw new Error("The render session is not available before the app is ready");
  const s = session.fromPartition(PARTITION);
  s.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  s.setPermissionCheckHandler(() => false);
  s.setDevicePermissionHandler(() => false);
  s.setDisplayMediaRequestHandler((_req, cb) => cb(null));
  s.setSpellCheckerEnabled(false);
  s.on("will-download", (e, item) => { e.preventDefault(); item.cancel(); });
  s.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !isAllowedRequestUrl(details.url) }));
  ses = s;
  return s;
}

export function setRenderUserAgent(userAgent: string): void {
  renderSession().setUserAgent(userAgent);
}

/** Forgets what the last crawl's pages stored: cookies, storage, service workers, caches. Never rejects. */
export async function clearRenderData(): Promise<void> {
  if (ses === null) return;
  const s = ses;
  const steps = [s.clearStorageData(), s.clearCache(), s.clearAuthCache(), s.clearHostResolverCache()];
  for (const r of await Promise.allSettled(steps)) {
    if (r.status === "rejected") log.warn("render", "Could not clear the render session", r.reason);
  }
}

/** True for the web contents of a render window. False before the session exists (so before app ready). */
export function isRenderContents(contents: WebContents): boolean {
  if (ses === null) return false;
  try {
    return contents.session === ses;
  } catch {
    return false;
  }
}

/**
 * Installs PAGE_GUARD_CODE for every document this render window loads, through the Chrome DevTools Protocol
 * (no devtools UI, nothing the page can reach). Never rejects: without it a page that prints hangs until the render
 * times out, and that window is then replaced.
 */
export async function installPageGuards(contents: WebContents): Promise<void> {
  try {
    await contents.loadURL("about:blank");          // a fresh contents has no page for the protocol to talk to yet
    if (!contents.debugger.isAttached()) contents.debugger.attach("1.3");
    await contents.debugger.sendCommand("Page.enable");   // without it the script is not run
    await contents.debugger.sendCommand("Page.addScriptToEvaluateOnNewDocument", { source: PAGE_GUARD_CODE });
  } catch (e) {
    log.warn("render", "Could not install the page guards of a render window", e);
  }
}

/**
 * Instead of lockDownContents for a render window: navigation and redirects are allowed (pages redirect and
 * script themselves around), but only to http(s); no popups, webviews, devtools, or beforeunload holding it open.
 */
export function lockDownRenderContents(contents: WebContents): void {
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-attach-webview", (e) => e.preventDefault());
  contents.on("will-navigate", (e) => { if (!isAllowedNavigation(e.url)) e.preventDefault(); });
  contents.on("will-frame-navigate", (e) => { if (!isAllowedRequestUrl(e.url)) e.preventDefault(); });
  contents.on("will-redirect", (e) => { if (!isAllowedNavigation(e.url)) e.preventDefault(); });
  contents.on("will-prevent-unload", (e) => e.preventDefault());
  contents.on("devtools-opened", () => contents.closeDevTools());
  contents.setAudioMuted(true);
}
