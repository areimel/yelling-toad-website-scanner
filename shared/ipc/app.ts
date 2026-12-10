import type { LinkKey } from "../brand";
import type { MenuContext } from "../commands";
import type { PerfMetrics } from "../perf";
import { event, invoke } from "./define";

export interface AppInfo { version: string; platform: string; electron: string; chrome: string; node: string; isPackaged: boolean }
export interface DeepLink { view: "home" | "settings" | "app"; appId?: string; recordId?: string }
// yelling-toad://home | yelling-toad://settings | yelling-toad://open/<appId>[/<recordId>]
// appId matches ^[a-z][a-z0-9-]{0,31}$, recordId isRecordId; the renderer checks appId against its registry.

export type UpdateState = "off" | "checking" | "current" | "available" | "failed";
export interface UpdateStatus { state: UpdateState; latest: { version: string; name: string } | null }

export const appIpc = {
  "app:info": invoke<[], AppInfo>(),
  "app:ready": invoke<[], void>(),                       // main then flushes queued app:deep-link
  "app:deep-link": event<DeepLink>(),
  "menu:set-context": invoke<[MenuContext], void>(),
  "menu:command": event<string>(),                       // command id; renderer checks it is active
  "window:set-guard": invoke<[message: string | null], void>(),
  "window:close-requested": event(),
  "window:confirm-close": invoke<[], void>(),
  "window:toggle-fullscreen": invoke<[], void>(),
  "log:write": invoke<[level: "info" | "warn" | "error", message: string], void>(),  // max 2 000 chars, 20/min
  "app:update-status": invoke<[], UpdateStatus>(),       // the page polls; nothing is pushed
  "app:perf-metrics": invoke<[], PerfMetrics>(),          // the footer polls every PERF_POLL_MS; nothing is pushed
  "links:open": invoke<[LinkKey], void>(),
  "links:open-release": invoke<[version: string], void>(),  // main builds the release address; the page sends no URL
} as const;
