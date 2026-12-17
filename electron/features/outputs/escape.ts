// Escaping for text that came from a crawled page: XML, Markdown and HTML. Pure; never imports electron.

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

/** Control characters (newlines and tabs included) become spaces. */
export function plainText(s: string): string {
  return s.replace(CONTROL, " ");
}

/** Text for an XML element: control characters become spaces, then & < > " ' are escaped. */
export function xmlEscape(s: string): string {
  return plainText(s).replace(/[&<>"']/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&apos;"));
}

/** Text for HTML (element or quoted attribute). */
export function htmlEscape(s: string): string {
  return xmlEscape(s).replace(/&apos;/g, "&#39;");
}

/** Text for one line of Markdown: control characters to spaces; \ * _ ` [ ] < > # | escaped; a leading - + or "1." too. */
export function mdEscape(s: string): string {
  const t = plainText(s).replace(/[\\*_`[\]<>#|]/g, (c) => `\\${c}`).replace(/&/g, "&amp;");
  return t.replace(/^(\s*)([-+]|\d+\.)/, (_m, sp: string, lead: string) => `${sp}\\${lead}`);
}

/** An address as the target of a Markdown link: nothing that could end the link or start markup. */
export function mdLinkUrl(url: string): string {
  return plainText(url).replace(/[()<>\s\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}
