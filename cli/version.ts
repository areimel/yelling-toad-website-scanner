// The CLI's version: package.json's, put in at build time by esbuild's `define` (scripts/build-electron.mjs) and by
// Vite's for vitest (vite.config.ts), the same constant the renderer uses. No package.json read at run time, so it
// works from inside an asar archive too.
declare const __APP_VERSION__: string;

export const CLI_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0-dev";
