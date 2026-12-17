// The report PDF's fonts as base64 woff2, bundled by esbuild's base64 loader (scripts/build-electron.mjs). Not imported
// by reportHtml.ts, so vitest never has to load a .woff2. Barlow regular and Barlow Condensed semibold, latin subset.
import regular from "@fontsource/barlow/files/barlow-latin-400-normal.woff2";
import condensed from "@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2";
import type { ReportFonts } from "./reportHtml";

export const REPORT_FONTS: ReportFonts = { regular, condensed };
