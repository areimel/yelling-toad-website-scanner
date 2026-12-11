import { getCollection } from "astro:content";
import { generatedPage, type DocsPageInfo } from "../config/pages/docs";

/** Every docs page, Markdown and generated, in reading order. One list for the nav, the index and previous/next. */
export async function getDocsPages(): Promise<DocsPageInfo[]> {
  const entries = await getCollection("docs");
  const pages: DocsPageInfo[] = entries.map((e) => ({
    slug: e.id,
    title: e.data.title,
    description: e.data.description,
    order: e.data.order,
  }));
  return [...pages, generatedPage].sort((a, b) => a.order - b.order);
}
