// Prints a report's HTML to a PDF in a hidden window of the render session, so renderSession.ts's lockdown applies
// (nothing but data: loads, no permissions, no downloads) and the render host accepts the window (isRenderContents).
// JavaScript is off in the window: the report has no script and a hostile page string could not run one. Electron only.
import { BrowserWindow } from "electron";
import { lockDownRenderContents, renderSession } from "../crawl/renderSession";

export const PRINT_TIMEOUT_MS = 60_000;

export async function printPdf(html: string): Promise<Buffer> {
  const win = new BrowserWindow({
    show: false, width: 900, height: 1200, skipTaskbar: true, focusable: false,
    webPreferences: {
      session: renderSession(), javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false,
      disableDialogs: true, spellcheck: false, webSecurity: true, devTools: false,
    },
  });
  const wc = win.webContents;
  lockDownRenderContents(wc);
  let timer: NodeJS.Timeout | undefined;
  try {
    const work = (async () => {
      await wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      return wc.printToPDF({ printBackground: true, pageSize: "A4" });
    })();
    work.catch(() => {});   // after a timeout the window is destroyed and this rejects; nobody is waiting
    const timeout = new Promise<never>((_ok, fail) => { timer = setTimeout(() => fail(new Error("Printing the report took too long")), PRINT_TIMEOUT_MS); });
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
    if (!win.isDestroyed()) win.destroy();
  }
}
