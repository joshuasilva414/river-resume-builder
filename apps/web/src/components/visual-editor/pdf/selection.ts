import {
  normalizedPdfText,
  type ResolvedNode,
  type Resume,
  resolveDocument,
  valueSpans,
} from "@river/domain/workspace";
import { indexContent } from "../projection";

type FieldRange = {
  id: string;
  label: string;
  start: number;
  end: number;
  editable?: { value: string; start: number };
};

export type PdfSelection = {
  id: string;
  label: string;
  caret?: { from: number; to: number };
};

function documentFields(resume: Resume) {
  const fields: FieldRange[] = [];
  const content = indexContent(resume.sections);
  const definitions = resume.template.document.definitions;
  let stream = "";
  function visit(node: ResolvedNode) {
    if (node.kind !== "text") return node.children.forEach(visit);
    const start = stream.length;
    const text = (node.bullet ? "• " : "") + node.spans.map((span) => span.text).join("");
    stream += normalizedPdfText(text);
    const field = node.contentId ? content.get(node.contentId)?.node : undefined;
    if (field?.kind !== "field") return;
    const range: FieldRange = { id: field.id, label: field.label, start, end: stream.length };
    if (["text", "bullet", "skill"].includes(field.value.kind)) {
      const definition = definitions.find((item) => item.id === node.definitionId);
      const prefix = definition?.fields.find((item) => item.key === field.key)?.prefix ?? "";
      const value = valueSpans(field.value)
        .map((span) => span.text)
        .join("");
      const valueStart = start + normalizedPdfText((node.bullet ? "• " : "") + prefix).length;
      if (!stream.startsWith(normalizedPdfText(value), valueStart)) return;
      range.editable = { value, start: valueStart };
    }
    fields.push(range);
  }
  resolveDocument(resume).children.forEach(visit);
  return { fields, stream };
}

/** Index the checked stream by position. A repeated word or identical role can occur on any page. */
export function pdfSelectionIndex(resume: Resume, pages: string[]) {
  const { fields, stream } = documentFields(resume);
  let offset = 0;
  const starts = pages.map((page) => {
    const start = offset;
    offset += normalizedPdfText(page).length;
    return start;
  });
  if (stream !== normalizedPdfText(pages.join(""))) return null;
  return { fields, starts, stream };
}

/** A failed verification can still identify the first changed character in the author's text. */
export function firstPdfMismatch(resume: Resume, printed: string): PdfSelection | undefined {
  const { fields, stream } = documentFields(resume);
  const actual = normalizedPdfText(printed);
  let i = 0;
  while (i < stream.length && stream[i] === actual[i]) i++;
  const field = fields.find(({ start, end }) => start <= i && i < end);
  if (!field) return;
  const { id, label, editable } = field;
  if (!editable) return { id, label };
  const offset = i - editable.start;
  return { id, label, caret: originalRange(editable.value, offset, offset + 1) };
}

export type PdfIndex = ReturnType<typeof pdfSelectionIndex>;

/** Locate the printed part of this field on its first page, even across a page break. */
export function printedField(index: PdfIndex, id?: string) {
  if (!index || !id) return;
  const field = index.fields.find((field) => field.id === id);
  if (!field) return;
  const page = index.starts.findLastIndex((start) => start <= field.start);
  const start = index.starts[page];
  if (start === undefined) return;
  const end = Math.min(field.end, index.starts[page + 1] ?? field.end);
  return {
    page: page + 1,
    offset: field.start - start,
    text: index.stream.slice(field.start, end),
  };
}

export type PrintedField = NonNullable<ReturnType<typeof printedField>>;

// Translate the PDF's compact character offsets back to UTF-16 boundaries in the original field.
function originalRange(value: string, start: number, end: number) {
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let offset = 0;
  let from: number | undefined;
  let to: number | undefined;
  for (const { segment, index } of segments.segment(value)) {
    const length = normalizedPdfText(segment).length;
    if (!length) continue;
    if (offset >= end) break;
    if (offset + length > start) {
      from ??= index;
      to = index + segment.length;
    }
    offset += length;
  }
  return from !== undefined && to !== undefined ? { from, to } : undefined;
}

export function pdfSelectionTarget(
  index: PdfIndex,
  pageNumber: number,
  before: string,
  selected: string,
): PdfSelection | undefined {
  const pageStart = index?.starts[pageNumber - 1];
  if (!index || pageStart === undefined) return;
  const start = pageStart + normalizedPdfText(before).length;
  const text = normalizedPdfText(selected);
  const end = start + text.length;
  if (!text || !index.stream.startsWith(text, start)) return;
  const field = index.fields.find((field) => field.start <= start && field.end >= end);
  if (!field) return;
  const { id, label, editable } = field;
  if (!editable) return { id, label };
  const caret = originalRange(editable.value, start - editable.start, end - editable.start);
  if (!caret) return;
  return { id, label, caret };
}

/** PDF.js may place multiple fields in a single span or split a field across several lines. */
export function printedRange(layer: HTMLElement, field: PrintedField) {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  const end = field.offset + field.text.length;
  for (let node = walker.nextNode(); node && offset < end; node = walker.nextNode()) {
    const value = node.textContent ?? "";
    const length = normalizedPdfText(value).length;
    if (length && offset + length > field.offset) {
      const bounds = originalRange(value, field.offset - offset, end - offset);
      if (bounds) {
        if (offset <= field.offset) range.setStart(node, bounds.from);
        range.setEnd(node, bounds.to);
      }
    }
    offset += length;
  }
  if (!range.collapsed && normalizedPdfText(range.toString()) === field.text) return range;
}
