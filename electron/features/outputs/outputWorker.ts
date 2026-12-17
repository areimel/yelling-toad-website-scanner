// The output worker (a worker_threads Worker, dist-electron/outputWorker.js): one "build" message in, one reply out,
// then it exits. Never imports electron. The fonts come from here, the only bundled entry that may import them.
import { parentPort } from "node:worker_threads";
import { buildOutputs } from "./buildOutputs";
import { isBuildMessage, type WorkerReply } from "./outputProtocol";
import { openCrawlReader } from "../crawl/crawlReaderCore";
import { REPORT_FONTS } from "./reportFonts";

const port = parentPort;
if (port !== null) {
  port.once("message", (m: unknown) => {
    void (async (): Promise<void> => {
      let reply: WorkerReply;
      try {
        if (!isBuildMessage(m)) throw new Error("The output worker got a message it does not know");
        const db = openCrawlReader(m.dbPath);
        try {
          const r = await buildOutputs({ db, crawlId: m.crawlId, spec: m.spec, dir: m.dir, now: m.now, fonts: REPORT_FONTS });
          reply = { t: "built", entries: r.entries, reportHtml: r.reportHtml };
        } finally {
          db.close();
        }
      } catch (e) {
        reply = { t: "error", message: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
      }
      port.postMessage(reply);   // the thread ends by itself: nothing is listening any more
    })();
  });
}
