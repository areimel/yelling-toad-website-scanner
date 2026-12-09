// robots.txt parsing and matching (RFC 9309). Pure: no electron, no dependencies.

const MAX_BYTES = 500 * 1024;
const MAX_DELAY_MS = 10_000;
/** Allow/Disallow rules kept per file; the rest are ignored. */
export const MAX_RULES = 20_000;

interface Rule {
  allow: boolean;
  /** Length of the normalised pattern: the specificity used to pick a winner. */
  length: number;
  match(target: string): boolean;
}

interface Group {
  agents: string[];
  rules: Rule[];
  crawlDelay: number | null;
}

export interface RobotsRules {
  groups: Group[];
  sitemaps: string[];
}

/** Rules for a missing, failed or unreadable robots.txt: everything is allowed. */
export const ALLOW_ALL: RobotsRules = Object.freeze({ groups: [], sitemaps: [] }) as RobotsRules;

/** Upper-case the hex digits of percent escapes and escape non-ASCII, so both sides compare the same way. */
function canon(s: string): string {
  let out = s;
  try {
    out = out.replace(/[^\u0000-\u007f]+/g, (m) => encodeURIComponent(m));
  } catch {
    // lone surrogate: leave as is
  }
  return out.replace(/%[0-9a-fA-F]{2}/g, (m) => m.toUpperCase());
}

/**
 * Compiles a robots pattern (`*` wildcards, optional trailing `$`) to a matcher. It walks the string with
 * indexOf and never backtracks, so a hostile robots.txt cannot stall the crawl the way a regex could.
 */
function compile(pattern: string): { match(target: string): boolean; length: number } {
  const p = canon(pattern);
  const anchored = p.endsWith("$");
  const parts = (anchored ? p.slice(0, -1) : p).split("*");
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] ?? "" : null;
  const middle = parts.slice(1, last === null ? 1 : -1).filter((part) => part !== "");
  const match = (target: string): boolean => {
    if (!target.startsWith(first)) return false;
    if (last === null) return anchored ? target.length === first.length : true;
    let pos = first.length;
    for (const part of middle) {
      const at = target.indexOf(part, pos);
      if (at < 0) return false;
      pos = at + part.length;
    }
    if (!anchored) return last === "" || target.indexOf(last, pos) >= 0;
    return target.length - last.length >= pos && target.endsWith(last);
  };
  return { match, length: p.length };
}

/** Parse robots.txt text. Input over 500 KB is truncated; a BOM, comments and unknown directives are ignored. */
export function parseRobots(text: string): RobotsRules {
  const input = text.length > MAX_BYTES ? text.slice(0, MAX_BYTES) : text;
  const groups: Group[] = [];
  const sitemapList: string[] = [];
  let current: Group | null = null;
  let collectingAgents = false;
  let ruleCount = 0;
  for (const rawLine of input.replace(/^﻿/, "").split(/\r\n|\r|\n/)) {
    const hash = rawLine.indexOf("#");
    const line = (hash >= 0 ? rawLine.slice(0, hash) : rawLine).trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!current || !collectingAgents) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      collectingAgents = true;
      if (value !== "") current.agents.push(value.toLowerCase());
    } else if (key === "sitemap") {
      if (value !== "") sitemapList.push(value);
    } else if (key === "allow" || key === "disallow") {
      collectingAgents = false;
      if (!current || value === "" || ruleCount >= MAX_RULES) continue;
      ruleCount++;
      const { match, length } = compile(value);
      current.rules.push({ allow: key === "allow", length, match });
    } else if (key === "crawl-delay") {
      collectingAgents = false;
      const n = Number(value);
      if (current && value !== "" && Number.isFinite(n) && n >= 0 && current.crawlDelay === null) current.crawlDelay = n;
    }
  }
  return { groups, sitemaps: sitemapList };
}

interface Applicable { rules: Rule[]; crawlDelays: (number | null)[] }
const applicableCache = new WeakMap<RobotsRules, Map<string, Applicable>>();

/** The rules and delays of the groups that apply to a token (all groups naming it, else all "*" groups), built once per token. */
function applicableFor(rules: RobotsRules, token: string): Applicable {
  let byToken = applicableCache.get(rules);
  if (byToken === undefined) { byToken = new Map(); applicableCache.set(rules, byToken); }
  const t = token.toLowerCase();
  let a = byToken.get(t);
  if (a === undefined) {
    const specific = rules.groups.filter((g) => g.agents.includes(t));
    const groups = specific.length > 0 ? specific : rules.groups.filter((g) => g.agents.includes("*"));
    a = { rules: groups.flatMap((g) => g.rules), crawlDelays: groups.map((g) => g.crawlDelay) };
    byToken.set(t, a);
  }
  return a;
}

/**
 * Whether `agentToken` may fetch `url` (matched on path plus query). The longest matching
 * pattern wins and allow wins a tie; no match means allowed. /robots.txt is always allowed.
 */
export function isAllowed(rules: RobotsRules, url: string, agentToken = "yellingtoad"): boolean {
  let target: string;
  try {
    const u = new URL(url);
    target = u.pathname + u.search;
  } catch {
    return true;
  }
  if (target === "/robots.txt") return true;
  target = canon(target);
  let best: Rule | null = null;
  for (const rule of applicableFor(rules, agentToken).rules) {
    if (!rule.match(target)) continue;
    if (!best || rule.length > best.length || (rule.length === best.length && rule.allow && !best.allow)) best = rule;
  }
  return best ? best.allow : true;
}

/** Crawl-delay in milliseconds for the token's group (capped at 10 s), or null when none is set. */
export function crawlDelayMs(rules: RobotsRules, agentToken = "yellingtoad"): number | null {
  for (const delay of applicableFor(rules, agentToken).crawlDelays) {
    if (delay !== null) return Math.min(MAX_DELAY_MS, Math.round(delay * 1000));
  }
  return null;
}

/** Every Sitemap URL listed in the file, in order (they apply regardless of group). */
export function sitemaps(rules: RobotsRules): string[] {
  return [...rules.sitemaps];
}
