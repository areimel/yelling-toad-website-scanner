import { app } from "electron";
import { brand } from "../../shared/brand";
import type { UpdateStatus } from "../../shared/ipc/app";
import { latestReleaseApiUrl } from "../../shared/release";
import { getSettings } from "../store/settings";
import { log } from "./logger";
import { parseLatestRelease, shouldCheck, toUpdateStatus } from "./updateCheckCore";

const MAX_BODY = 256 * 1024;
let status: UpdateStatus = { state: "off", latest: null };
let started = false;

export function getUpdateStatus(): UpdateStatus {
  return status;
}

async function readCapped(res: Response): Promise<string> {
  const length = Number(res.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_BODY) throw new Error("Response too large");
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY) { void reader.cancel(); throw new Error("Response too large"); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Once per run: asks GitHub for the latest release. Only main makes this request; the page never does. */
export function startUpdateCheck(): void {
  if (started) return;
  started = true;
  const forced = process.env.APP_UPDATE_CHECK === "1" && !app.isPackaged;
  if (!shouldCheck({ enabled: getSettings().checkForUpdates, isPackaged: app.isPackaged, forced })) return;
  status = { state: "checking", latest: null };
  void (async () => {
    try {
      const res = await fetch(latestReleaseApiUrl(), {
        signal: AbortSignal.timeout(8000),
        headers: { accept: "application/vnd.github+json", "user-agent": `${brand.packageName}/${app.getVersion()}` },
        redirect: "error",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: unknown = JSON.parse(await readCapped(res));
      status = toUpdateStatus(app.getVersion(), parseLatestRelease(json));
      if (status.state === "failed") log.warn("update", "Update check: unusable release answer");
    } catch (e) {
      status = { state: "failed", latest: null };
      log.warn("update", "Update check failed", e);
    }
  })();
}
