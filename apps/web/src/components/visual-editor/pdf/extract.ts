import { safeLinkSchema } from "@river/domain/workspace";
import { GlobalWorkerOptions, getDocument, type PageViewport } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { z } from "zod";

GlobalWorkerOptions.workerSrc = workerUrl;

const linkAnnotation = z.object({
  subtype: z.literal("Link"),
  rect: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  url: safeLinkSchema,
});

// Use the embedded URL, which may differ from the visible text. Percentages survive zoom.
function linkRegions(items: unknown[], viewport: PageViewport) {
  return items.flatMap((item) => {
    const link = linkAnnotation.safeParse(item).data;
    if (!link) return [];
    const [left, bottom, right, top] = link.rect;
    const [x1, y1] = viewport.convertToViewportPoint(left, bottom);
    const [x2, y2] = viewport.convertToViewportPoint(right, top);
    if (x1 === undefined || x2 === undefined || y1 === undefined || y2 === undefined) return [];
    return [
      {
        href: link.url,
        bounds: {
          left: `${(Math.min(x1, x2) * 100) / viewport.width}%`,
          top: `${(Math.min(y1, y2) * 100) / viewport.height}%`,
          width: `${(Math.abs(x2 - x1) * 100) / viewport.width}%`,
          height: `${(Math.abs(y2 - y1) * 100) / viewport.height}%`,
        },
      },
    ];
  });
}

/** Preserve PDF stream order. The editor can display the very same verified document. */
export async function openPdf(bytes: ArrayBuffer, includeLinks = false) {
  const task = getDocument({ data: new Uint8Array(bytes.slice(0)) });
  try {
    const document = await task.promise;
    const { width, height } = (await document.getPage(1)).getViewport({ scale: 1 });
    const pages: string[] = [];
    const lines: number[] = [];
    const links: ReturnType<typeof linkRegions>[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const [content, annotations] = await Promise.all([
        page.getTextContent(),
        includeLinks ? page.getAnnotations() : [],
      ]);
      if (includeLinks) links.push(linkRegions(annotations, page.getViewport({ scale: 1 })));
      // Separate link and formatting runs can share the same line in the generated PDF.
      const baselines = new Set<number>();
      for (const item of content.items) {
        if ("str" in item && item.str.trim()) baselines.add(Math.round(item.transform[5]));
      }
      lines.push(baselines.size);
      pages.push(
        content.items
          .flatMap((item) => ("str" in item ? [item.str, item.hasEOL ? "\n" : " "] : []))
          .join(""),
      );
      page.cleanup();
    }
    return {
      text: pages.join("\n"),
      pages: document.numPages,
      view: { document, width, height, textByPage: pages, lines, links },
    };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export type PdfView = Awaited<ReturnType<typeof openPdf>>["view"];

export async function extractPdfText(bytes: ArrayBuffer) {
  const { view, text, pages } = await openPdf(bytes);
  await view.document.loadingTask.destroy();
  return { text, pages };
}
