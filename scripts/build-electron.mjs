import { readFileSync } from "node:fs";
import { build, context } from "esbuild";

// Two builds sharing one set of options: the app (main, preload, crawlWorker) and the CLI (cli.js, which needs a
// shebang banner, and esbuild's banner applies to every output of a build).
//
// crawlWorker and outputWorker run in worker threads and cli runs under plain Node: neither may ever import electron (it would load
// nothing useful there and break the guarantee that the engine and the CLI run without it). htmlparser2 is bundled
// like any dependency; only electron and node:sqlite stay external.
const GUARDED = ["dist-electron/crawlWorker.js", "dist-electron/outputWorker.js", "dist-electron/cli.js"];

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

/** For each guarded output of this build, the electron imports reached from it, from the esbuild metafile. */
function electronImports(metafile) {
  const found = [];
  for (const out of GUARDED) {
    const entry = metafile.outputs[out];
    if (!entry) continue;                    // not an output of this build
    for (const i of entry.imports) {
      if (i.path === "electron" || i.path.startsWith("electron/")) found.push(`${out} imports ${i.path}`);
    }
  }
  return found;
}

/** `expected`: the guarded outputs this build must produce, so a renamed entry cannot slip past the guard. */
const electronGuard = (expected) => ({
  name: "no-electron-guard",
  setup(b) {
    b.onEnd((result) => {
      if (!result.metafile) return undefined;
      const missing = expected.filter((o) => !result.metafile.outputs[o]).map((o) => `(no ${o} in the build output)`);
      const bad = [...missing, ...electronImports(result.metafile)];
      if (bad.length > 0) {
        const text = `${bad.join("; ")}: the crawl engine and the CLI must never import electron`;
        console.error(`build-electron: ${text}`);   // printed here so watch mode shows it too
        return { errors: [{ text }] };
      }
      return undefined;
    });
  },
});

const shared = {
  outdir: "dist-electron",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron", "node:sqlite"],
  loader: { ".woff2": "base64" },   // the report's fonts (electron/features/outputs/reportFonts.ts)
  sourcemap: true,
  metafile: true,
  logLevel: "warning",
};

const appOptions = {
  ...shared,
  entryPoints: { main: "electron/main.ts", preload: "electron/preload.ts", crawlWorker: "electron/engine/worker.ts", outputWorker: "electron/features/outputs/outputWorker.ts" },
  plugins: [electronGuard(["dist-electron/crawlWorker.js", "dist-electron/outputWorker.js"])],
};

const cliOptions = {
  ...shared,
  entryPoints: { cli: "cli/main.ts" },
  banner: { js: "#!/usr/bin/env node" },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },   // cli/version.ts, as vite.config.ts does for the page
  plugins: [electronGuard(["dist-electron/cli.js"])],
};

if (process.argv.includes("--watch")) {
  const contexts = await Promise.all([context(appOptions), context(cliOptions)]);
  await Promise.all(contexts.map((c) => c.watch()));
} else {
  try {
    await Promise.all([build(appOptions), build(cliOptions)]);
  } catch {
    console.error("build-electron: failed");
    process.exit(1);
  }
}
