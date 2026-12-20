import {
  type ContentNode,
  contentResolver,
  fieldValueSchema,
  identitySchema,
  layoutPath,
  type ResolvedNode,
  richTextSchema,
  type VisualTemplate,
  visualStyleSchema,
} from "@river/domain/workspace";
import { z } from "zod";

export const projectionAttrsSchema = z.object({
  id: z.string().min(1).max(2048),
  layoutId: identitySchema,
  definitionId: identitySchema,
  contentId: z.string(),
  parentContentId: z.string(),
  label: z.string(),
  kind: z.enum(["row", "column", "text"]),
  style: visualStyleSchema,
  spans: richTextSchema,
  value: fieldValueSchema.optional(),
  placeholder: z.string(),
  bullet: z.boolean(),
  groupRoot: z.boolean(),
  section: z.boolean(),
  selectable: z.boolean(),
  dragId: z.string(),
  dragScope: z.string(),
  horizontal: z.boolean(),
  fieldKey: z.string(),
});
export type ProjectionAttrs = z.infer<typeof projectionAttrsSchema>;
export type EditorSelection = Pick<
  ProjectionAttrs,
  "id" | "layoutId" | "definitionId" | "contentId"
>;
export function selectionFromElement({ dataset }: HTMLElement): EditorSelection {
  return {
    id: dataset.visualId ?? "",
    layoutId: dataset.layoutId ?? "",
    definitionId: dataset.definitionId ?? "",
    contentId: dataset.contentId ?? "",
  };
}

export function contentPath(nodes: ContentNode[], id: string): ContentNode[] {
  for (const node of nodes) {
    if (node.id === id) return [node];
    if (node.kind === "group") {
      const found = contentPath(node.children, id);
      if (found.length) return [node, ...found];
    }
  }
  return [];
}
export function indexContent(sections: ContentNode[]) {
  const index = new Map<string, { node: ContentNode; parent?: ContentNode }>();
  function visit(nodes: ContentNode[], parent?: ContentNode) {
    for (const node of nodes) {
      index.set(node.id, { node, parent });
      if (node.kind === "group") visit(node.children, node);
    }
  }
  visit(sections);
  return index;
}

export type ProjectedNode = {
  type: "visualContainer" | "visualField";
  attrs: { view: ProjectionAttrs };
  content?: ProjectedNode[];
};

/** Section objects are immutable. Undo can revisit the same section without resolving it again. */
export function createDocumentProjector(template: VisualTemplate, mode: "template" | "resume") {
  const cache = new WeakMap<ContentNode, ProjectedNode>();
  const bindings = new Map(template.sections.map((section) => [section.key, section.definitionId]));
  return (sections: ContentNode[]) => {
    const { resolveGroup } = contentResolver(template, true);
    const content: ProjectedNode[] = [];
    for (const section of sections) {
      const cached = cache.get(section);
      if (cached) {
        content.push(cached);
        continue;
      }
      const binding = bindings.get(section.key);
      const resolved = binding && resolveGroup(section, binding);
      if (!resolved) continue;
      const node = projectSection(resolved, template, mode, indexContent([section]));
      cache.set(section, node);
      content.push(node);
    }
    return { type: "doc", content };
  };
}

function projectSection(
  section: ResolvedNode,
  template: VisualTemplate,
  mode: "template" | "resume",
  index: ReturnType<typeof indexContent>,
) {
  const project = (view: ResolvedNode, parent?: ResolvedNode): ProjectedNode => {
    const definition = template.definitions.find((item) => item.id === view.definitionId),
      entry = view.contentId ? index.get(view.contentId) : undefined,
      content = entry?.node;
    const groupRoot = content?.kind === "group" && definition?.layout.id === view.layoutId;
    const parentContent = entry?.parent;
    const section = groupRoot && !parentContent;
    const field = definition?.fields.find((field) => field.key === view.fieldKey);
    const layoutParent =
      mode === "template" && definition
        ? layoutPath(definition.layout, view.layoutId).at(-2)
        : undefined;
    const listItem = content?.kind === "field" && field?.repeat;
    const nestedCopy = parent?.layoutId === view.layoutId;
    const selectable =
      mode === "template" ? !nestedCopy : !!(groupRoot || content?.kind === "field");
    const canDrag =
      mode === "template"
        ? !!layoutParent || section
        : section || (groupRoot && !!parentContent) || listItem;
    const scope = section
      ? "sections"
      : mode === "template"
        ? `layout:${view.definitionId}:${content?.kind === "group" ? content.id : parentContent?.id}:${layoutParent?.id}`
        : `content:${parentContent?.id}:${content?.key}`;
    const attrs: ProjectionAttrs = {
      id: view.id,
      layoutId: view.layoutId,
      definitionId: view.definitionId,
      contentId: view.contentId ?? "",
      parentContentId: parentContent?.id ?? "",
      label: groupRoot
        ? content.label
        : (field?.label ??
          (view.kind === "text" ? "Label" : view.kind === "row" ? "Row" : "Column")),
      kind: view.kind,
      style: view.style,
      spans: view.spans,
      value: mode === "resume" && content?.kind === "field" ? content.value : undefined,
      placeholder: view.placeholder ?? "",
      bullet: !!view.bullet,
      groupRoot: !!groupRoot,
      section: !!section,
      selectable,
      dragId:
        canDrag && selectable
          ? section
            ? (content?.id ?? "")
            : mode === "template"
              ? view.layoutId
              : (content?.id ?? "")
          : "",
      dragScope: scope,
      horizontal: mode === "template" ? layoutParent?.kind === "row" : parent?.kind === "row",
      fieldKey: view.fieldKey ?? "",
    };
    return {
      type: view.kind === "text" ? "visualField" : "visualContainer",
      attrs: { view: attrs },
      ...(view.kind === "text"
        ? {}
        : { content: view.children.map((child) => project(child, view)) }),
    };
  };
  return project(section);
}
