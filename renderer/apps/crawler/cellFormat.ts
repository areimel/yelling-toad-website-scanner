// How one grid cell is drawn, by column type. Pure: the grid wraps the result in a span.
import type { ColumnType } from "../../../shared/crawl/columns";
import type { Cell } from "../../../shared/crawl/types";
import { formatBytes } from "../../utils/format";

export const NO_VALUE = "–";

export type CellTone = "ok" | "redirect" | "error";
export interface FormattedCell {
  text: string;
  /** Colour class suffix: only status codes carry one. */
  tone?: CellTone;
  /** The full value when the text is shortened. */
  title?: string;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** The scheme and host (with port) of a start address; null when it does not parse. */
export function originOf(startUrl: string): string | null {
  try {
    const u = new URL(startUrl);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** The path and query of an address on `origin`; the whole address otherwise. */
export function shortUrl(value: string, origin: string | null): string {
  if (origin && value.startsWith(origin)) {
    const rest = value.slice(origin.length);
    if (rest === "") return "/";
    if (rest[0] === "/" || rest[0] === "?" || rest[0] === "#") return rest[0] === "/" ? rest : `/${rest}`;
  }
  return value;
}

export function statusTone(code: number): CellTone | undefined {
  if (code >= 200 && code < 300) return "ok";
  if (code >= 300 && code < 400) return "redirect";
  if (code >= 400) return "error";
  return undefined;
}

/** A time of day in the local zone. */
export function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** `origin`: the crawl's start origin, for shortening internal addresses. */
export function formatCell(type: ColumnType, value: Cell, origin: string | null): FormattedCell {
  if (value === null || value === "") return { text: type === "text" || type === "url" ? "" : NO_VALUE };
  if (type === "url") {
    const text = shortUrl(String(value), origin);
    return text === value ? { text } : { text, title: String(value) };
  }
  if (type === "text" || type === "enum") {
    const text = type === "enum" ? String(value).replaceAll("_", " ") : String(value);
    return { text };
  }
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return { text: String(value) };
  switch (type) {
    case "status": return { text: String(num), tone: statusTone(num) };
    case "bytes": return { text: formatBytes(num) };
    case "ms": return { text: `${Math.round(num).toLocaleString("en-US")} ms` };
    case "bool": return { text: num ? "Yes" : "No" };
    case "time": return { text: formatClock(num) };
    default: return { text: Math.round(num).toLocaleString("en-US") };
  }
}
