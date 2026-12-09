// Crawl:export-csv: asks where to save, then streams every row of the view to a temp file and renames it into place.
import { open, rename, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { dirname, extname } from "node:path";
import type { ExportQuery, ExportResult } from "../../../shared/crawl/types";
import { collection } from "../../store/collection";
import { getWindow } from "../../window";
import { confirmReplace, pickSaveFile } from "../files";
import { log } from "../logger";
import { CSV_BOM, csvLine } from "./csvCore";
import { exportFileName } from "./crawlFilesCore";
import { iterateRows } from "./crawlQuery";
import { openReader } from "./crawlReader";

const CHUNK_ROWS = 2000;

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
    const rowsWritten = await writeAtomically(target, header, rows);
    return { saved: true, rows: rowsWritten };
  } finally {
    try { db.close(); } catch { /* already closed */ }
  }
}

async function writeAtomically(target: string, header: string[], rows: Iterable<(string | number | null)[]>): Promise<number> {
  const temp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  let count = 0;
  try {
    const fh = await open(temp, "wx");
    try {
      let buf = CSV_BOM + csvLine(header);
      let inBuf = 0;
      for (const row of rows) {
        buf += csvLine(row);
        count++;
        if (++inBuf >= CHUNK_ROWS) {
          await fh.write(buf);
          buf = "";
          inBuf = 0;
        }
      }
      if (buf !== "") await fh.write(buf);
    } finally {
      await fh.close();
    }
    await rename(temp, target);
    return count;
  } catch (e) {
    await rm(temp, { force: true }).catch(() => undefined);
    log.warn("crawl", `CSV export to ${dirname(target)} failed`, e);
    throw new Error("Could not save the CSV file. Check that the folder is writable and has enough space.");
  }
}
