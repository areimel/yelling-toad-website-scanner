import { build, context } from "esbuild";

// crawlWorker runs in a worker thread: it must never import electron (it would load nothing useful there and
// break the guarantee that the engine runs under plain Node). htmlparser2 is bundled into it like any dependency;
// only electron and node:sqlite stay external.
const WORKER_OUT = "dist-electron/crawlWorker.js";

/** Names of the electron imports reached from the crawl worker's output, from the esbuild metafile. */
function electronImports(metafile) {
  const out = metafile.outputs[WORKER_OUT];
  if (!out) return [`(no ${WORKER_OUT} in the build output)`];
  return out.imports.filter((i) => i.path === "electron" || i.path.startsWith("electron/")).map((i) => i.path);
}

const workerGuard = {
  name: "crawl-worker-guard",
  setup(b) {
    b.onEnd((result) => {
      if (!result.metafile) return;
      const bad = electronImports(result.metafile);
      if (bad.length > 0) {
        const text = `${WORKER_OUT} imports ${bad.join(", ")}: the crawl engine must never import electron`;
        console.error(`build-electron: ${text}`);   // printed here so watch mode shows it too
        return { errors: [{ text }] };
      }
      return undefined;
    });
  },
};

const options = {
  entryPoints: { main: "electron/main.ts", preload: "electron/preload.ts", crawlWorker: "electron/engine/worker.ts" },
  outdir: "dist-electron",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron", "node:sqlite"],
  sourcemap: true,
  metafile: true,
  logLevel: "warning",
  plugins: [workerGuard],
};

if (process.argv.includes("--watch")) {
  const ctx = await context(options);
  await ctx.watch();
} else {
  try {
    await build(options);
  } catch {
    console.error("build-electron: failed");
    process.exit(1);
  }
}
