// Types for the plain .mjs helpers the capture scripts and the e2e fixture share.
declare module "*/scripts/lib/display.mjs" {
  export const DISPLAY_NUM: string;
  export function displayEnv(): { DISPLAY: string; XAUTHORITY: string };
  export function ensureDisplay(): Promise<void>;
  export const PREFIX: string;
  export function takeLock(): Promise<void>;
  export function dropLock(): void;
}
declare module "*/scripts/lib/seed.mjs" {
  export function seedProfile(dir: string, opts?: { light?: boolean; empty?: boolean }): void;
}
