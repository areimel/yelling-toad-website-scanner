// Rendered mode: up to two hidden, locked-down windows that load a page, let its scripts run for settleMs and hand
// back the DOM. Requests wait in a FIFO queue. One pool per rendered crawl: crawlManager prepares it when the crawl
// starts and destroys it when the crawl ends; main destroys it on window close and on quit, because hidden windows
// would keep the app from quitting. A render never rejects: every failure is an outcome with ok false.
import { BrowserWindow } from "electron";
import type { RenderRequest } from "../../../shared/crawl/protocol";
import { log } from "../logger";
import {
  READ_DOM_CODE, READ_GRACE_MS, STOPPED, TIMED_OUT, buildOutcome, failure, httpStatus, isFatalLoadFailure, poolSize,
  renderBudget, shouldRecycle, type RenderOutcome,
} from "./renderCore";
import { clearRenderData, installPageGuards, renderSession, setRenderUserAgent } from "./renderSession";

const ISOLATED_WORLD = 999;
const RESET_TIMEOUT_MS = 3_000;

export interface RenderPoolOptions { concurrency: number; userAgent: string }

interface Job { req: RenderRequest; arrivedAt: number; settled: boolean; resolve(o: RenderOutcome): void }
/** What the window's listeners tell the render in progress. */
interface Hooks { navigated(code: number): void; loaded(): void; failed(desc: string): void; gone(why: string): void; abort(): void }
interface Slot { win: BrowserWindow; guarded: Promise<void>; renders: number; busy: boolean; broken: boolean; hooks: Hooks | null }

let opts: RenderPoolOptions | null = null;
let gen = 0;                                  // bumped by prepare and destroy: work of an older pool stops
let ready: Promise<void> = Promise.resolve(); // the session is cleared before the first render of a crawl
const queue: Job[] = [];
const slots: Slot[] = [];

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function finish(job: Job, o: RenderOutcome): void {
  if (job.settled) return;
  job.settled = true;
  job.resolve(o);
}

/** Per crawl, before its first render: a fresh pool with this crawl's user agent and a cleared session. */
export function prepareRenderPool(o: RenderPoolOptions): void {
  destroyRenderPool();
  opts = o;
  setRenderUserAgent(o.userAgent);
  ready = clearRenderData();
}

/** Destroys every render window and answers every waiting or running request with STOPPED. Safe to call any time. */
export function destroyRenderPool(): void {
  gen++;
  opts = null;
  for (const job of queue.splice(0)) finish(job, failure(STOPPED));
  for (const slot of slots.splice(0)) {
    slot.hooks?.abort();
    if (!slot.win.isDestroyed()) slot.win.destroy();
  }
}

/** The Renderer given to crawlRender.setRenderer. */
export function renderWithPool(req: RenderRequest): Promise<RenderOutcome> {
  if (opts === null) return Promise.resolve(failure("Rendering is not available"));
  return new Promise((resolve) => {
    queue.push({ req, arrivedAt: Date.now(), settled: false, resolve });
    pump();
  });
}

function pump(): void {
  while (opts !== null && queue.length > 0) {
    let slot = slots.find((s) => !s.busy);
    if (slot === undefined) {
      if (slots.length >= poolSize(opts.concurrency)) return;
      try {
        slot = createSlot();
      } catch (e) {
        log.error("render", "Could not create a render window", e);
        for (const job of queue.splice(0)) finish(job, failure("Could not open a render window"));
        return;
      }
    }
    const job = queue.shift() as Job;
    slot.busy = true;
    void runJob(slot, job, gen);
  }
}

function createSlot(): Slot {
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900, skipTaskbar: true, focusable: false,
    webPreferences: {
      session: renderSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
      disableDialogs: true, images: false, spellcheck: false, webSecurity: true, devTools: false,
    },
  });
  const wc = win.webContents;
  const slot: Slot = { win, guarded: installPageGuards(wc), renders: 0, busy: false, broken: false, hooks: null };
  wc.setAudioMuted(true);
  wc.on("did-navigate", (_e, _url, code) => slot.hooks?.navigated(code));
  wc.on("did-finish-load", () => slot.hooks?.loaded());
  wc.on("did-fail-load", (_e, code, desc, _url, isMainFrame) => { if (isFatalLoadFailure(code, isMainFrame)) slot.hooks?.failed(desc); });
  wc.on("render-process-gone", (_e, d) => { slot.broken = true; slot.hooks?.gone(`The page crashed (${d.reason})`); });
  wc.on("unresponsive", () => { slot.broken = true; slot.hooks?.gone("The page stopped responding"); });
  win.on("closed", () => { slot.broken = true; slot.hooks?.abort(); });
  slots.push(slot);
  return slot;
}

async function runJob(slot: Slot, job: Job, myGen: number): Promise<void> {
  try {
    await ready;
    await slot.guarded;
    if (myGen !== gen || slot.win.isDestroyed()) { finish(job, failure(STOPPED)); return; }
    const budget = renderBudget({ now: Date.now(), arrivedAt: job.arrivedAt, timeoutMs: job.req.timeoutMs, settleMs: job.req.settleMs });
    if (budget === null) { finish(job, failure("Timed out waiting for a render window")); return; }
    slot.renders++;
    finish(job, await renderOne(slot, job.req, budget));
  } catch (e) {
    finish(job, failure(errorText(e)));
  }
  if (myGen !== gen) return;                // destroyed meanwhile: the slot is gone
  if (!slot.broken) await reset(slot);
  if (myGen !== gen) return;
  slot.busy = false;
  if (shouldRecycle(slot)) dropSlot(slot);
  pump();
}

/** Back to about:blank so the page's timers and sockets stop. A window that cannot get there is replaced. */
async function reset(slot: Slot): Promise<void> {
  if (slot.win.isDestroyed()) { slot.broken = true; return; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((res) => { timer = setTimeout(() => res("timeout"), RESET_TIMEOUT_MS); });
  try {
    const r = await Promise.race([slot.win.webContents.loadURL("about:blank").then(() => "ok" as const), timeout]);
    if (r === "timeout") slot.broken = true;
  } catch {
    slot.broken = true;
  } finally {
    clearTimeout(timer);
  }
}

function dropSlot(slot: Slot): void {
  const i = slots.indexOf(slot);
  if (i >= 0) slots.splice(i, 1);
  if (!slot.win.isDestroyed()) slot.win.destroy();
}

/** Reads the DOM in an isolated world, giving up after READ_GRACE_MS (a hung page never answers). */
async function readDom(slot: Slot): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((res) => { timer = setTimeout(() => { slot.broken = true; res(null); }, READ_GRACE_MS); });
  try {
    return await Promise.race([slot.win.webContents.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code: READ_DOM_CODE }]), timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** load -> did-finish-load -> settleMs -> read. The whole render is held to `budget` ms, then stopped and read. */
function renderOne(slot: Slot, req: RenderRequest, budget: number): Promise<RenderOutcome> {
  const wc = slot.win.webContents;
  return new Promise<RenderOutcome>((resolve) => {
    let phase: "load" | "settle" | "read" | "done" = "load";
    let status: number | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const currentUrl = (): string | null => (wc.isDestroyed() ? null : wc.getURL() || null);

    const end = (o: RenderOutcome): void => {
      if (phase === "done") return;
      phase = "done";
      clearTimeout(settleTimer);
      clearTimeout(hardTimer);
      if (slot.hooks === hooks) slot.hooks = null;
      resolve(o);
    };
    const collect = async (error: string | null): Promise<void> => {
      if (phase === "read" || phase === "done") return;
      phase = "read";
      clearTimeout(settleTimer);
      clearTimeout(hardTimer);
      const html = await readDom(slot);
      end(buildOutcome({ html, finalUrl: currentUrl(), status, error }));
    };
    const hooks: Hooks = {
      navigated: (code) => { if (phase === "load" || phase === "settle") status = httpStatus(code); },
      loaded: () => {
        if (phase !== "load") return;
        phase = "settle";
        settleTimer = setTimeout(() => void collect(null), req.settleMs);
      },
      failed: (desc) => { if (phase === "load") end(failure(`The page did not load (${desc})`, null, status)); },
      gone: (why) => { log.warn("render", why); end(failure(why, null, status)); },
      abort: () => end(failure(STOPPED)),
    };
    const hardTimer = setTimeout(() => {
      if (phase !== "load" && phase !== "settle") return;
      if (!wc.isDestroyed()) wc.stop();
      void collect(TIMED_OUT);
    }, budget);
    slot.hooks = hooks;
    // Failures arrive through did-fail-load; the promise's rejection repeats them (or is ERR_ABORTED by a later navigation).
    wc.loadURL(req.url).catch(() => undefined);
  });
}
