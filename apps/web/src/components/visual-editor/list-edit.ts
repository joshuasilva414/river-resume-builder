import { type FieldValue, plainRichText } from "@river/domain/workspace";

export type ListValue = Extract<FieldValue, { kind: "bullet" | "skill" }>;
export type ListEdit = (values: ListValue[], caret?: "start" | "end" | "finish") => void;

/** Only split unambiguous lists. A paragraph containing line wraps stays rich text. */
export function pastedItems(kind: ListValue["kind"], text: string): ListValue[] | null {
  if (kind === "skill") {
    const skills = text
      .split(/[,;\r\n\t]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (skills.length < 2 || skills.some((item) => item.length > 500)) return null;
    return skills.map((value) => ({ kind: "skill", value }));
  }
  const marker = /^(?:[•*–-]|\d+[.)])\s+/;
  const lines = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (lines.length < 2 || !lines.every((line) => marker.test(line))) return null;
  return lines.map((line) => ({ kind: "bullet", value: plainRichText(line.replace(marker, "")) }));
}
