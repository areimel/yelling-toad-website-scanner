import { compareVersions, isVersion } from "../../shared/release";
import type { UpdateStatus } from "../../shared/ipc/app";

const NAME_MAX = 120;

/** Reads only `tag_name` and `name` from a GitHub release; every other field (html_url included) is ignored. */
export function parseLatestRelease(json: unknown): { version: string; name: string } | null {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  const o = json as Record<string, unknown>;
  if (typeof o.tag_name !== "string" || o.tag_name.length > 100) return null;
  const version = o.tag_name.startsWith("v") ? o.tag_name.slice(1) : o.tag_name;
  if (!isVersion(version)) return null;
  const raw = typeof o.name === "string" ? o.name.slice(0, 2000) : "";
  const name = raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "").trim().slice(0, NAME_MAX).trim();
  return { version, name: name || `Version ${version}` };
}

export function toUpdateStatus(current: string, latest: { version: string; name: string } | null): UpdateStatus {
  if (!latest) return { state: "failed", latest: null };
  return { state: compareVersions(latest.version, current) > 0 ? "available" : "current", latest };
}

export function shouldCheck(o: { enabled: boolean; isPackaged: boolean; forced: boolean }): boolean {
  return o.enabled && (o.isPackaged || o.forced);
}
