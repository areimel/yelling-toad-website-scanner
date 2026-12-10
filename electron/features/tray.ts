import { Menu, Tray, app, nativeImage } from "electron";
import { brand } from "../../shared/brand";
import { showWindow } from "../window";
import { assetPath } from "./assets";
import { log } from "./logger";

// Icon from assetPath("tray.png"); menu: Show <name>, status line, Quit. Where there is no tray
// (or no icon file) createTray logs and leaves hasTray() false; nothing else depends on it.
let tray: Tray | null = null;
let status: string | null = null;
let menuStatus: string | null = null;

const alive = (): Tray | null => (tray && !tray.isDestroyed() ? tray : null);

function renderText(): void {
  const t = alive();
  if (!t) return;
  t.setToolTip(status ? `${brand.name}: ${status}` : brand.name);
  if (process.platform === "darwin") t.setTitle(status ?? "");
}

/** Rebuilt only when its status line changes: a rebuild re-exports the whole menu (over D-Bus on Linux). */
function renderMenu(): void {
  const t = alive();
  if (!t) return;
  t.setContextMenu(Menu.buildFromTemplate([
    { label: `Show ${brand.name}`, click: () => showWindow() },
    ...(menuStatus ? [{ label: menuStatus, enabled: false }] : []),
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ]));
}

export function createTray(): void {
  if (alive()) return;
  try {
    const icon = nativeImage.createFromPath(assetPath("tray.png"));
    if (icon.isEmpty()) { log.warn("tray", "No tray icon found; running without a tray"); return; }
    tray = new Tray(process.platform === "darwin" ? icon.resize({ width: 18, height: 18 }) : icon);
    tray.on("click", () => showWindow());
    renderText();
    renderMenu();
  } catch (e) {
    tray = null;
    log.warn("tray", "Could not create a tray icon", e);
  }
}

/**
 * `text` goes in the tooltip and the macOS menu-bar title; `menuText` (default `text`) in a disabled item of the menu.
 * Give a menu text that changes rarely when `text` changes often (live counts). null clears either.
 */
export function setTrayStatus(text: string | null, menuText: string | null = text): void {
  if (text !== status) { status = text; renderText(); }
  if (menuText !== menuStatus) { menuStatus = menuText; renderMenu(); }
}

export function hasTray(): boolean {
  return alive() !== null;
}
