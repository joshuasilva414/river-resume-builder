import { Font } from "@react-pdf/renderer";
import type {
  ResolvedDocument,
  ResolvedNode,
  RichText,
  VisualStyle,
} from "@river/domain/workspace";

type Face = Pick<VisualStyle, "fontFamily" | "italic" | "weight"> & { fontSize: number };

const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });

async function fontMeasure(face: Face, span: RichText[number]) {
  const descriptor: Parameters<typeof Font.load>[0] = {
    fontFamily: face.fontFamily === "serif" ? "River Serif" : "River Sans",
    fontWeight: span.bold || face.weight === "bold" ? 700 : 400,
    fontStyle: span.italic || face.italic ? "italic" : "normal",
  };
  await Font.load(descriptor);
  const font = Font.getFont(descriptor).data;
  if (!font) throw Error("The PDF font could not be loaded.");
  return (text: string) => (font.layout(text).advanceWidth * face.fontSize) / font.unitsPerEm;
}

const sum = (widths: number[]) => widths.reduce((total, width) => total + width, 0);
const gaps = (node: ResolvedNode) => (node.style.gap ?? 0) * (node.children.length - 1);

/** Measure the adjacent fields in a fixed row, such as the dates beside an employer. */
async function intrinsicWidth(node: ResolvedNode, parent: Face): Promise<number> {
  if (node.style.width !== undefined) return node.style.width;
  const face = { ...parent, ...node.style };
  const padding = (node.style.padding ?? 0) * 2;
  if (node.kind === "text") {
    const widths = await Promise.all(
      node.spans.map(async (span) => {
        const measure = await fontMeasure(face, span);
        return measure(span.text);
      }),
    );
    return padding + sum(widths);
  }
  const widths = await Promise.all(node.children.map((child) => intrinsicWidth(child, face)));
  return padding + (node.kind === "row" ? sum(widths) + gaps(node) : Math.max(0, ...widths));
}

/** React PDF can crop an unbroken word. Wrap it without inserting a hyphen into the URL or identifier. */
function splitWord(word: string, width: number, measure: (text: string) => number) {
  if (measure(word) <= width) return word;
  const lines: string[] = [];
  const widths = new Map<string, number>();
  let line = "";
  let used = 0;
  for (const { segment } of segments.segment(word)) {
    const advance = widths.get(segment) ?? measure(segment);
    widths.set(segment, advance);
    if (line && used + advance > width) {
      lines.push(line);
      line = "";
      used = 0;
    }
    line += segment;
    used += advance;
  }
  return [...lines, line].join("\n");
}

/** Only change the print projection. Keep the original strings for PDF verification. */
export async function wrapLongWords(document: ResolvedDocument) {
  const jobs: Promise<void>[] = [];
  function visit(node: ResolvedNode, parent: Face, available: number, row?: ResolvedNode) {
    const style = node.style;
    const face = { ...parent, ...style };
    const width = Math.min(available, style.width ?? available) - (style.padding ?? 0) * 2;
    if (node.kind !== "text") {
      const fixed = node.kind === "row" && !node.fieldKey && node.children.length > 1;
      for (const child of node.children) visit(child, face, width, fixed ? node : undefined);
      return;
    }

    // Short tokens already fit. Leave the usual case to the renderer without extra font loads.
    const minWidth = row ? width / 2 : width;
    const maxLength = minWidth / (face.fontSize * 1.3);
    if (
      !node.spans.some(
        ({ text }) =>
          text.length > maxLength && text.split(/\s+/u).some((word) => word.length > maxLength),
      )
    )
      return;
    async function wrap() {
      const adjacent = row
        ? await Promise.all(
            row.children
              .filter((child) => child !== node)
              .map((child) => intrinsicWidth(child, parent)),
          )
        : [];
      const remaining = width - sum(adjacent) - (row ? gaps(row) : 0);
      const limit = Math.max(
        face.fontSize,
        Math.max(minWidth, remaining) - (node.bullet ? face.fontSize * 0.9 : 0),
      );
      for (const [i, span] of node.spans.entries()) {
        const measure = await fontMeasure(face, span);
        const text = span.text.replace(/\S+/gu, (word) => splitWord(word, limit, measure));
        // Individual spans can be shared with the source résumé.
        if (text !== span.text) node.spans[i] = { ...span, text };
      }
    }
    jobs.push(wrap());
  }
  const page = document.page.size === "A4" ? 595.28 : 612;
  const face = { ...document.style, fontSize: document.style.fontSize ?? 10 };
  for (const child of document.children) visit(child, face, page - document.page.margin * 2);
  await Promise.all(jobs);
}
