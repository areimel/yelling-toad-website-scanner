// robots.txt parsing and matching (RFC 9309). Pure: no electron, no dependencies.

const MAX_BYTES = 500 * 1024;
const MAX_DELAY_MS = 10_000;

interface Rule {
  allow: boolean;
  /** Length of the normalised pattern: the specificity used to pick a winner. */
  length: number;
  re: RegExp;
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

function compile(pattern: string): { re: RegExp; length: number } {
  const p = canon(pattern);
  const anchored = p.endsWith("$");
  const body = anchored ? p.slice(0, -1) : p;
  const source = body.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return { re: new RegExp("^" + source + (anchored ? "$" : "")), length: p.length };
}

/** Parse robots.txt text. Input over 500 KB is truncated; a BOM, comments and unknown directives are ignored. */
export function parseRobots(text: string): RobotsRules {
  const input = text.length > MAX_BYTES ? text.slice(0, MAX_BYTES) : text;
  const groups: Group[] = [];
  const sitemapList: string[] = [];
  let current: Group | null = null;
  let collectingAgents = false;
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
      if (!current || value === "") continue;
      const { re, length } = compile(value);
      current.rules.push({ allow: key === "allow", length, re });
    } else if (key === "crawl-delay") {
      collectingAgents = false;
      const n = Number(value);
      if (current && value !== "" && Number.isFinite(n) && n >= 0 && current.crawlDelay === null) current.crawlDelay = n;
    }
  }
  return { groups, sitemaps: sitemapList };
}

/** The groups that apply to a token: all groups naming it, else all "*" groups, else none. */
function groupsFor(rules: RobotsRules, token: string): Group[] {
  const t = token.toLowerCase();
  const specific = rules.groups.filter((g) => g.agents.includes(t));
  return specific.length > 0 ? specific : rules.groups.filter((g) => g.agents.includes("*"));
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
  for (const group of groupsFor(rules, agentToken)) {
    for (const rule of group.rules) {
      if (!rule.re.test(target)) continue;
      if (!best || rule.length > best.length || (rule.length === best.length && rule.allow && !best.allow)) best = rule;
    }
  }
  return best ? best.allow : true;
}

/** Crawl-delay in milliseconds for the token's group (capped at 10 s), or null when none is set. */
export function crawlDelayMs(rules: RobotsRules, agentToken = "yellingtoad"): number | null {
  for (const group of groupsFor(rules, agentToken)) {
    if (group.crawlDelay !== null) return Math.min(MAX_DELAY_MS, Math.round(group.crawlDelay * 1000));
  }
  return null;
}

/** Every Sitemap URL listed in the file, in order (they apply regardless of group). */
export function sitemaps(rules: RobotsRules): string[] {
  return [...rules.sitemaps];
}
