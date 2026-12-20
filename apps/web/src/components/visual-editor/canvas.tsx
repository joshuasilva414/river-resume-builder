import type { EntryDefinition, Resume, VisualStyle } from "@river/domain/workspace";
import { type Editor, Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  EditorContent,
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
} from "@tiptap/react";
import { GripVertical, Plus } from "lucide-react";
import {
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  memo,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { type DocumentDragRef, documentStartDrag } from "./drag";
import type { Exit, FieldCaret, FieldProps } from "./field-frame";
import { InlineField } from "./inline-field";
import type { ListEdit } from "./list-edit";
import {
  createDocumentProjector,
  type EditorSelection,
  type ProjectedNode,
  type ProjectionAttrs,
  projectionAttrsSchema,
  selectionFromElement,
} from "./projection";

export type CanvasCommands = {
  mode: "template" | "resume";
  resume: Resume;
  selection: EditorSelection[];
  editing: { id: string; caret?: FieldCaret; point?: { left: number; top: number } } | null;
  select: (selection: EditorSelection, additive?: boolean) => void;
  edit: (target: CanvasCommands["editing"]) => void;
  setValue: (id: string, ...args: Parameters<FieldProps["onChange"]>) => void;
  editList: (id: string, ...args: Parameters<ListEdit>) => void;
  notify: (message: string) => void;
  move: (
    source: EditorSelection,
    target: string,
    position: "before" | "after",
    section: boolean,
  ) => void;
  add: (groupId: string, key: string) => void;
  drag: DocumentDragRef;
};
const CanvasContext = createContext<{
  mode: CanvasCommands["mode"];
  selection: EditorSelection[];
  editing: CanvasCommands["editing"];
  actions: RefObject<CanvasCommands>;
  definitions: EntryDefinition[];
} | null>(null);
export function browserStyle(style: VisualStyle): CSSProperties {
  return {
    fontFamily:
      style.fontFamily === undefined
        ? undefined
        : style.fontFamily === "serif"
          ? '"River Serif",serif'
          : '"River Sans",sans-serif',
    fontSize: style.fontSize === undefined ? undefined : `${style.fontSize}pt`,
    fontWeight: style.weight,
    fontStyle: style.italic ? "italic" : undefined,
    color: style.color,
    textAlign: style.align,
    padding: style.padding === undefined ? undefined : `${style.padding}pt`,
    gap: style.gap === undefined ? undefined : `${style.gap}pt`,
    flexGrow: style.grow ?? 0,
    flexShrink: style.grow === 0 ? 0 : 1,
    flexBasis: "auto",
    width: style.width === undefined ? undefined : `${style.width}pt`,
    borderBottom: style.borderBottom ? "0.5pt solid #d9dde3" : undefined,
    breakInside: style.keepTogether ? "avoid" : undefined,
  };
}
function VisualNode({ node }: NodeViewProps) {
  const context = useContext(CanvasContext);
  const attrs = useMemo(() => projectionAttrsSchema.parse(node.attrs.view), [node.attrs.view]);
  if (!context) return null;
  const selected = context.selection.some((item) =>
    context.mode === "template"
      ? item.layoutId === attrs.layoutId && item.definitionId === attrs.definitionId
      : item.id === attrs.id,
  );
  return (
    <VisualBlock
      attrs={attrs}
      actions={context.actions}
      mode={context.mode}
      selected={selected}
      editing={context.editing?.id === attrs.contentId ? context.editing : null}
      definition={context.definitions.find((item) => item.id === attrs.definitionId)}
      empty={node.childCount === 0}
    />
  );
}

// An edit changes one field. Keep the other Tiptap node views and their DOM stable.
const VisualBlock = memo(function VisualBlock({
  attrs,
  actions,
  mode,
  selected,
  editing,
  definition,
  empty,
}: {
  attrs: ProjectionAttrs;
  actions: RefObject<CanvasCommands>;
  mode: CanvasCommands["mode"];
  selected: boolean;
  editing: CanvasCommands["editing"];
  definition?: EntryDefinition;
  empty: boolean;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const { value } = attrs;
  const selection: EditorSelection = {
    id: attrs.id,
    layoutId: attrs.layoutId,
    definitionId: attrs.definitionId,
    contentId: attrs.contentId,
  };
  const repeatFields = attrs.groupRoot
    ? (definition?.fields.filter((field) => field.repeat) ?? [])
    : [];
  const choose = (additive = false) => {
    if (attrs.selectable) actions.current.select(selection, additive);
  };
  const startEdit = (event?: MouseEvent<HTMLDivElement>) => {
    if (value && mode === "resume")
      actions.current.edit({
        id: attrs.contentId,
        point: event ? { left: event.clientX, top: event.clientY } : undefined,
      });
  };
  const field = attrs.kind === "text";
  const finishEdit = (reason: Exit) => {
    const current = fieldRef.current?.closest<HTMLElement>("[data-visual-leaf]");
    const canvas = current?.closest(".visual-canvas");
    if (current && canvas && (reason === "next" || reason === "previous")) {
      const fields = [...canvas.querySelectorAll<HTMLElement>("[data-editable-field]")];
      const next = fields[fields.indexOf(current) + (reason === "next" ? 1 : -1)];
      if (next?.dataset.contentId) {
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest", inline: "nearest" });
        actions.current.select(selectionFromElement(next));
        actions.current.edit({ id: next.dataset.contentId });
        return;
      }
    }
    actions.current.edit(null);
    if (reason !== "outside") current?.focus({ preventScroll: true });
  };
  const inline =
    !!editing &&
    !!value &&
    (value.kind === "text" || value.kind === "bullet" || value.kind === "skill");
  const format = inline
    ? definition?.fields.find((field) => field.key === attrs.fieldKey)
    : undefined;
  return (
    <NodeViewWrapper
      className={`visual-node ${attrs.kind === "row" ? "visual-row" : "visual-column"} ${attrs.groupRoot ? "visual-group" : ""} ${attrs.section ? "visual-section" : ""} ${selected && attrs.selectable ? "visual-selected" : ""} ${editing ? "visual-editing" : ""}`}
      style={browserStyle(attrs.style)}
      hidden={field && !attrs.contentId && !attrs.spans.length}
      data-visual-id={attrs.id}
      data-visual-leaf={field ? "true" : undefined}
      data-editable-field={mode === "resume" && value && field ? "true" : undefined}
      data-horizontal={attrs.horizontal || undefined}
      data-wrap={attrs.kind === "row" && attrs.fieldKey ? "true" : undefined}
      data-layout-id={attrs.layoutId}
      data-definition-id={attrs.definitionId}
      data-content-id={attrs.contentId}
      data-selectable={attrs.selectable ? "true" : undefined}
      data-drag-id={attrs.dragId || undefined}
      data-drag-scope={attrs.dragScope}
      data-drag-label={attrs.label}
      contentEditable={field ? false : undefined}
      tabIndex={attrs.selectable ? 0 : -1}
      role={attrs.selectable ? "group" : undefined}
      aria-label={attrs.selectable ? `${attrs.label} block` : undefined}
      onClick={(event: MouseEvent<HTMLDivElement>) => {
        if (!attrs.selectable) return;
        event.stopPropagation();
        if (editing) return;
        choose(event.shiftKey);
        if (!event.shiftKey && value && (!attrs.spans.length || selected)) startEdit(event);
      }}
      onDoubleClick={(event: MouseEvent<HTMLDivElement>) => {
        event.stopPropagation();
        if (editing) return;
        choose();
        startEdit(event);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.target !== event.currentTarget) return;
        if (["Enter", "F2"].includes(event.key)) {
          event.preventDefault();
          choose();
          startEdit();
        }
        if (event.key === "Escape") actions.current.edit(null);
      }}
    >
      {attrs.selectable && (attrs.dragId || attrs.groupRoot) && (
        <div
          className={`visual-node-tools ${attrs.groupRoot ? "visual-block-tools" : ""}`}
          contentEditable={false}
        >
          {attrs.dragId && (
            <button
              type="button"
              className="visual-grip"
              title={`Drag to move ${attrs.label.toLowerCase()}`}
              aria-label={`Move ${attrs.label}`}
              onPointerDown={(event) => {
                const source = event.currentTarget.closest<HTMLElement>(".visual-node"),
                  editor = source?.closest(".visual-canvas");
                if (!source || !editor) return;
                documentStartDrag(event, actions.current.drag, {
                  sourceId: attrs.dragId,
                  source,
                  label: attrs.label,
                  hint: attrs.section
                    ? "Drag between sections"
                    : "Move within this list · Esc to cancel",
                  horizontal: attrs.horizontal,
                  select: () => choose(),
                  targets: () =>
                    [...editor.querySelectorAll<HTMLElement>("[data-drag-id]")]
                      .filter((element) => element.dataset.dragScope === attrs.dragScope)
                      .map((element) => ({
                        id: element.dataset.dragId ?? "",
                        label:
                          element
                            .querySelector(".visual-prose")
                            ?.textContent?.trim()
                            .slice(0, 44) ||
                          element.dataset.dragLabel ||
                          "Block",
                        element,
                      })),
                  drop: (id, position) =>
                    actions.current.move(selection, id, position, attrs.section),
                });
              }}
            >
              <GripVertical size={16} />
            </button>
          )}
          {mode === "resume" &&
            repeatFields.length === 1 &&
            repeatFields.map((field) => (
              <button
                type="button"
                key={field.id}
                className="visual-add"
                title={`Add ${field.label}`}
                aria-label={`Add ${field.label} to ${attrs.label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  actions.current.add(attrs.contentId, field.key);
                }}
              >
                <Plus size={16} />
              </button>
            ))}
        </div>
      )}
      {field ? (
        <div
          className="visual-field"
          ref={fieldRef}
          data-bullet={attrs.bullet || undefined}
          data-inline={inline || undefined}
          style={
            inline
              ? ({
                  "--field-prefix": JSON.stringify(
                    attrs.spans.length ? (format?.prefix ?? "") : "",
                  ),
                  "--field-suffix": JSON.stringify(
                    attrs.spans.length ? (format?.suffix ?? "") : "",
                  ),
                } as CSSProperties)
              : undefined
          }
        >
          {attrs.bullet && (
            <span aria-hidden="true" className="visual-bullet">
              •{" "}
            </span>
          )}
          <div
            aria-hidden={inline || undefined}
            className={attrs.spans.length ? "visual-prose" : "visual-placeholder"}
          >
            {attrs.spans.length
              ? attrs.spans.map((span, index) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: Spans have no identity; field identity owns selection and editing.
                    key={index}
                    style={{
                      fontWeight: span.bold ? 700 : undefined,
                      fontStyle: span.italic ? "italic" : undefined,
                      textDecoration: span.href ? "underline" : undefined,
                    }}
                  >
                    {span.text}
                  </span>
                ))
              : attrs.placeholder}
          </div>
          {editing && value && (
            <InlineField
              point={editing.point}
              caret={editing.caret}
              fieldKey={attrs.fieldKey}
              notify={(message) => actions.current.notify(message)}
              editList={
                format?.repeat
                  ? (...args) => actions.current.editList(attrs.contentId, ...args)
                  : undefined
              }
              horizontal={attrs.horizontal}
              label={attrs.label}
              value={value}
              exit={finishEdit}
              onChange={(...args) => actions.current.setValue(attrs.contentId, ...args)}
            />
          )}
        </div>
      ) : (
        <NodeViewContent
          className={attrs.kind === "row" ? "visual-children-row" : "visual-children-column"}
        />
      )}
      {!field && empty && (
        <div className="visual-placeholder visual-empty" contentEditable={false}>
          {mode === "resume" && attrs.fieldKey ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                actions.current.add(attrs.contentId, attrs.fieldKey);
              }}
            >
              <Plus size={14} /> Add {attrs.label.toLowerCase()}
            </button>
          ) : (
            `Empty ${attrs.label.toLowerCase()}`
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
});
const nodes = [
  Node.create({ name: "doc", topNode: true, content: "visualBlock*" }),
  Node.create({ name: "text", group: "inline" }),
  ...(["visualContainer", "visualField"] as const).map((name) =>
    Node.create({
      name,
      group: "visualBlock",
      content: name === "visualContainer" ? "visualBlock*" : undefined,
      atom: name === "visualField",
      selectable: false,
      draggable: false,
      addAttributes: () => ({ view: { default: null } }),
      parseHTML: () => [{ tag: `div[data-visual-type="${name}"]` }],
      renderHTML: ({ HTMLAttributes }) =>
        name === "visualContainer" ? ["div", HTMLAttributes, 0] : ["div", HTMLAttributes],
      addNodeView: () => ReactNodeViewRenderer(VisualNode),
    }),
  ),
];
/** Preserve the active node view during typing. Rebuild only if the ordered identities changed. */
function syncProjection(editor: Editor, projection: { type: string; content: ProjectedNode[] }) {
  const transaction = editor.state.tr;
  function patch(parent: ProseMirrorNode, children: ProjectedNode[], position: number): boolean {
    if (parent.childCount !== children.length) return false;
    for (const [index, child] of children.entries()) {
      const previous = parent.child(index);
      if (previous.type.name !== child.type || previous.attrs.view.id !== child.attrs.view.id)
        return false;
      if (!previous.hasMarkup(previous.type, child.attrs))
        transaction.setNodeMarkup(position, undefined, child.attrs);
      if (child.content && !patch(previous, child.content, position + 1)) return false;
      position += previous.nodeSize;
    }
    return true;
  }
  if (!patch(editor.state.doc, projection.content, 0))
    editor.commands.setContent(projection, { emitUpdate: false });
  else if (transaction.docChanged) editor.view.dispatch(transaction);
}

export function VisualCanvas({
  commands,
  paperRef,
  fit,
  onFit,
  scale = "fit",
}: {
  commands: CanvasCommands;
  paperRef: RefObject<HTMLDivElement | null>;
  fit: number;
  onFit: (fit: number) => void;
  scale?: "fit" | number;
}) {
  const template = commands.resume.template.document;
  const project = useMemo(
    () => createDocumentProjector(template, commands.mode),
    [template, commands.mode],
  );
  const projection = useMemo(
    () => project(commands.resume.sections),
    [project, commands.resume.sections],
  );
  const editor = useEditor({
    extensions: nodes,
    editable: false,
    immediatelyRender: false,
    content: projection,
    editorProps: {
      attributes: {
        class: "visual-canvas",
        role: "document",
        "aria-label": "Editable résumé canvas",
      },
    },
  });
  useLayoutEffect(() => {
    if (editor) syncProjection(editor, projection);
  }, [editor, projection]);
  const actions = useRef(commands);
  useLayoutEffect(() => {
    actions.current = commands;
  });
  const { mode, selection, editing } = commands;
  const context = useMemo(
    () => ({
      mode,
      selection,
      editing,
      actions,
      definitions: template.definitions,
    }),
    [mode, selection, editing, template.definitions],
  );
  const paperWidth = template.page.size === "A4" ? 595.28 : 612;
  const zoom = scale === "fit" ? fit : scale;
  useLayoutEffect(() => {
    const paper = paperRef.current;
    const stage = paper?.parentElement;
    if (!paper || !stage || Number(paper.style.zoom) === zoom) return;
    // Measure both sides of the zoom in the same frame. The browser may clamp scrollTop
    // while zooming out, and wrapped lines don't scale by an exact ratio.
    const viewport = stage.getBoundingClientRect();
    const selected = paper.querySelector(".visual-editing, .visual-selected");
    const before = selected?.getBoundingClientRect();
    const origin = paper.getBoundingClientRect();
    const center = viewport.top + viewport.height / 2;
    const offset = (center - origin.top) / origin.height;
    const scrolled = stage.scrollTop > 0;
    paper.style.zoom = String(zoom);
    if (!origin.height) return;
    if (
      selected &&
      before &&
      before.top < viewport.bottom &&
      before.bottom > viewport.top &&
      before.height < viewport.height
    ) {
      const after = selected.getBoundingClientRect();
      stage.scrollTop += after.top - before.top + (after.height - before.height) / 2;
      if (after.left < viewport.left || after.right > viewport.right) {
        stage.scrollLeft +=
          after.left - viewport.left - Math.max(32, (viewport.width - after.width) / 2);
      }
    } else if (scrolled) {
      const next = paper.getBoundingClientRect();
      stage.scrollTop += next.top + offset * next.height - center;
    }
  }, [paperRef, zoom]);
  useEffect(() => {
    const parent = paperRef.current?.parentElement;
    if (!parent) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0)
        onFit(Math.min(1, Math.max(0.4, entry.contentRect.width / ((paperWidth * 4) / 3))));
    });
    observer.observe(parent);
    return () => observer.disconnect();
  }, [paperRef, paperWidth, onFit]);
  return (
    <CanvasContext value={context}>
      <div
        ref={paperRef}
        className="visual-paper"
        data-mode={commands.mode}
        style={{
          ...browserStyle({ fontFamily: "sans", fontSize: 10, ...template.style }),
          minHeight: template.page.size === "A4" ? "841.89pt" : "792pt",
          width: `${paperWidth}pt`,
          padding: `${template.page.margin}pt`,
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </CanvasContext>
  );
}
