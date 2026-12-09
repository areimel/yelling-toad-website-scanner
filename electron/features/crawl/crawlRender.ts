// The seam for rendered mode: the worker asks main for the rendered HTML of a page; a later commit sets the renderer.
import type { RenderRequest, RenderResult } from "../../../shared/crawl/protocol";

export type Renderer = (req: RenderRequest) => Promise<Omit<RenderResult, "t" | "reqId">>;

let renderer: Renderer | null = null;

export function setRenderer(fn: Renderer | null): void {
  renderer = fn;
}

export function renderPage(req: RenderRequest): Promise<Omit<RenderResult, "t" | "reqId">> {
  if (renderer === null) {
    return Promise.resolve({ ok: false, finalUrl: null, status: null, html: null, truncated: false, error: "Rendering is not available" });
  }
  return renderer(req);
}
