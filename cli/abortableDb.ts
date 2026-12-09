// A read-only crawl connection that stops reading rows once a signal is aborted, so a long `--export` can be cut short
// without the export code knowing about signals: iterateRows (crawlQuery.ts) pulls rows through `prepare(sql).iterate()`,
// and the next row after the abort throws. The export writer then removes its temp file as it does for any failure.
import type { DatabaseSync } from "node:sqlite";

/** What an aborted read throws. */
export class AbortedRead extends Error {
  constructor() {
    super("Interrupted");
    this.name = "AbortedRead";
  }
}

/** `db` with every statement's `iterate()` checked against `signal` before each row (and once before the first). */
export function abortableDb(db: DatabaseSync, signal: AbortSignal): DatabaseSync {
  const check = (): void => { if (signal.aborted) throw new AbortedRead(); };
  return new Proxy(db, {
    get(target, prop) {
      if (prop !== "prepare") {
        const v = Reflect.get(target, prop, target) as unknown;
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      }
      return (sql: string) => {
        check();
        const stmt = target.prepare(sql);
        return new Proxy(stmt, {
          get(s, p) {
            if (p === "iterate") {
              return function* (...params: unknown[]) {
                check();
                for (const row of (s.iterate as (...a: unknown[]) => Iterable<unknown>).call(s, ...params)) {
                  check();
                  yield row;
                }
              };
            }
            const v = Reflect.get(s, p, s) as unknown;
            return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(s) : v;
          },
        });
      };
    },
  });
}
