// Crawl:export-csv: asks where to save, then streams every row of the view to a temp file and renames it into place.
import { dirname, extname } from "node:path";
import type { ExportQuery, ExportResult } from "../../../shared/crawl/types";
import { collection } from "../../store/collection";
import { getWindow } from "../../window";
import { confirmReplace, pickSaveFile } from "../files";
import { log } from "../logger";
import { writeCsvFile } from "./csvWrite";
import { exportFileName } from "./crawlFilesCore";
import { iterateRows } from "./crawlQuery";
import { openReader } from "./crawlReader";

/** Asks for a file, then writes the CSV. `saved` is false when the person cancelled; `rows` counts data rows written. */
export async function exportCsv(q: ExportQuery): Promise<ExportResult> {
  const rec = collection("crawls").get(q.crawlId);
  const db = openReader(q.crawlId);     // its own connection: the cached ones may be evicted while the export streams
  try {
    const picked = await pickSaveFile({
      title: "Export CSV", filters: [{ name: "CSV", extensions: ["csv"] }],
      defaultName: exportFileName(rec?.startUrl ?? "", q.view, new Date()),
    });
    if (picked === null || getWindow() === null) return { saved: false, rows: 0 };
    let target = picked;
    if (extname(picked).toLowerCase() !== ".csv") {
      target = `${picked}.csv`;
      if (!(await confirmReplace(target)) || getWindow() === null) return { saved: false, rows: 0 };
    }
    const { header, rows } = iterateRows(db, q);
    const rowsWritten = await writeCsvFile(target, header, rows, (_m, e) => log.warn("crawl", `CSV export to ${dirname(target)} failed`, e));
    return { saved: true, rows: rowsWritten };
  } finally {
    try { db.close(); } catch { /* already closed */ }
  }
}
