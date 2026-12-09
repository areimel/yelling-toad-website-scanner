// Writing a CSV to a sink or atomically to a file. No electron, no logger: the caller may pass a `warn` callback.
import { open, rename, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import type { Cell } from "../../../shared/crawl/types";
import { CSV_BOM, csvLine } from "./csvCore";

const CHUNK_ROWS = 2000;

/** Takes one chunk of text; a promise is awaited before the next chunk is built (file writes, stream backpressure). */
export type CsvSink = (chunk: string) => void | Promise<void>;

/** BOM, header, then every row, handed to `write` in chunks of 2000 rows. Returns the number of data rows. */
export async function writeCsv(write: CsvSink, header: readonly string[], rows: Iterable<Cell[]>): Promise<number> {
  let count = 0;
  let buf = CSV_BOM + csvLine(header);
  let inBuf = 0;
  for (const row of rows) {
    buf += csvLine(row);
    count++;
    if (++inBuf >= CHUNK_ROWS) {
      await write(buf);
      buf = "";
      inBuf = 0;
    }
  }
  if (buf !== "") await write(buf);
  return count;
}

/** Writes to `${target}.<hex>.tmp` (exclusive create), then renames it over `target`. Returns the data row count. */
export async function writeCsvFile(
  target: string, header: readonly string[], rows: Iterable<Cell[]>,
  warn?: (message: string, error: unknown) => void,
): Promise<number> {
  const temp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    const fh = await open(temp, "wx");
    let count: number;
    try {
      count = await writeCsv(async (chunk) => { await fh.write(chunk); }, header, rows);
    } finally {
      await fh.close();
    }
    await rename(temp, target);
    return count;
  } catch (e) {
    await rm(temp, { force: true }).catch(() => undefined);
    warn?.("CSV export failed", e);
    throw new Error("Could not save the CSV file. Check that the folder is writable and has enough space.");
  }
}
