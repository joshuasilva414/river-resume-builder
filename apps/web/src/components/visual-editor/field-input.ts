import { formatDate, safeLinkSchema } from "@river/domain/workspace";
import { parseDateInput } from "~/components/workspace/value-input";

export function linkAddress(input: string) {
  const value = input.trim();
  // Accept an ordinary domain without changing the allowed URL schemes.
  const address = /^[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/u.test(value) ? `https://${value}` : value;
  return safeLinkSchema.safeParse(address).data;
}

const months = new Map<string, number>();
for (let month = 1; month <= 12; month++) {
  const date = { precision: "month" as const, year: 2000, month };
  for (const format of ["long", "short"] as const) {
    months.set(formatDate(date, format).split(" ")[0]?.toLowerCase() ?? "", month);
  }
}

/** Accept the month labels as they appear on the page, plus the existing numeric precisions. */
export function editorDate(input: string) {
  const text = input.trim();
  const full = /^([a-z]+)\.? (\d{1,2}),? (\d{4})$/i.exec(text);
  if (full?.[1])
    return parseDateInput(`${full[3]}-${months.get(full[1].toLowerCase())}-${full[2]}`);
  const match = /^([a-z]+|\d{1,2})\.?[ /-]+(\d{4})$/i.exec(text);
  if (match?.[1]) {
    const month = months.get(match[1].toLowerCase()) ?? match[1];
    return parseDateInput(`${match[2]}-${month}`);
  }
  return parseDateInput(text);
}
