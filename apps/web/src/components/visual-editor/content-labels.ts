import {
  type ContentGroup,
  type ContentNode,
  populated,
  valueSpans,
} from "@river/domain/workspace";

export function contentText(node: ContentNode): string {
  return node.kind === "field"
    ? valueSpans(node.value)
        .map((span) => span.text)
        .join("")
    : node.children.map(contentText).filter(Boolean).join(" · ");
}

export function entryName(group: ContentGroup): string {
  const preferred = group.children.find(
    (item) =>
      item.kind === "field" &&
      ["employer", "institution", "name"].includes(item.key) &&
      populated(item.value),
  );
  const first =
    preferred ??
    group.children.find(
      (item) => item.kind === "field" && item.value.kind === "text" && populated(item.value),
    );
  return first ? contentText(first) : group.label;
}

export function entryRole(group: ContentGroup) {
  const role = group.children.find((node) => node.key === "role" || node.key === "degree");
  return role && contentText(role);
}

export function entryTitle(group: ContentGroup): string {
  const title = entryName(group);
  const detail = entryRole(group);
  return detail && title !== detail ? `${title} · ${detail}` : title;
}

export function entryDates(group: ContentGroup): string {
  return ["start", "end"]
    .map((key) => group.children.find((item) => item.key === key))
    .map((node) => node && contentText(node))
    .filter(Boolean)
    .join(" – ");
}
