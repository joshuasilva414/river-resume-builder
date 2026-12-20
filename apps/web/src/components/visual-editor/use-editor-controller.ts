import {
  blankGroup,
  blankValue,
  type ContentNode,
  changeDefinition,
  cloneContent,
  findContent,
  hasValue,
  layoutPath,
  mapContent,
  moveLayout,
  moveSibling,
  newIdentity,
  parseResume,
  parseTemplate,
  populated,
  type Resume,
  removeTemplateNode,
  type VisualTemplate,
} from "@river/domain/workspace";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CanvasCommands } from "./canvas";
import type { FieldCaret } from "./field-frame";
import { templatePreview } from "./preview-fixtures";
import { contentPath, type EditorSelection, selectionFromElement } from "./projection";
import {
  type EditorPayload,
  type EditorRecord,
  type HistoryGroup,
  useWorkspaceDraft,
} from "./use-draft";

type Destination =
  | { id: string; edit: boolean; caret?: FieldCaret }
  | { definitionId: string; layoutId: string };

export function useEditorController(initial: EditorRecord, ownerId: string) {
  const draft = useWorkspaceDraft(initial, ownerId);
  const [notice, setNotice] = useState<{
    message: string;
    undoTarget?: EditorPayload;
    undoLabel: string;
  } | null>(null);
  const notify = (message: string, undoTarget?: EditorPayload, undoLabel = "Undo change") =>
    setNotice({ message, undoTarget, undoLabel });
  useEffect(() => {
    if (!notice) return;
    if (notice.undoTarget && draft.payload !== notice.undoTarget) {
      setNotice(null);
      return;
    }
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice, draft.payload]);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [selection, setSelection] = useState<EditorSelection[]>([]),
    [editing, setEditing] = useState<CanvasCommands["editing"]>(null),
    [samples, setSamples] = useState(2),
    [suggestionTarget, setSuggestionTarget] = useState<string | null>(null);
  const [destination, setDestination] = useState<Destination | null>(null);
  const paper = useRef<HTMLDivElement>(null);
  const drag = useRef<(() => void) | null>(null);
  const mode = draft.payload.kind;
  const resume = useMemo(
    () =>
      draft.payload.kind === "resume"
        ? draft.payload.data
        : templatePreview(draft.payload.data, samples),
    [draft.payload, samples],
  );
  const updateTemplate = (update: (template: VisualTemplate) => VisualTemplate, group?: string) =>
    draft.change(
      (payload) =>
        payload.kind === "template"
          ? (() => {
              try {
                const data = parseTemplate(update(payload.data));
                setCommandError(null);
                return { ...payload, data };
              } catch {
                setCommandError(
                  "This change would create an invalid or circular template. Choose another container or entry structure.",
                );
                return payload;
              }
            })()
          : payload,
      group,
    );
  const updateResume = (update: (resume: Resume) => Resume, group?: HistoryGroup) =>
    draft.change(
      (payload) =>
        payload.kind === "resume" ? { ...payload, data: update(payload.data) } : payload,
      group,
    );
  const select = (item: EditorSelection, additive = false) => {
    setEditing(null);
    setSelection((previous) =>
      additive
        ? previous.some((existing) => existing.id === item.id)
          ? previous.filter((existing) => existing.id !== item.id)
          : [...previous, item]
        : [item],
    );
  };
  const reveal = (id: string, edit = false, caret?: FieldCaret) =>
    setDestination({ id, edit, caret });
  const revealLayout = (definitionId: string, layoutId: string) =>
    setDestination({ definitionId, layoutId });
  const focusDestination = useEffectEvent((destination: Destination) => {
    if ("layoutId" in destination) {
      const { layoutId, definitionId } = destination;
      const target = paper.current?.querySelector<HTMLElement>(
        `[data-selectable][data-definition-id="${CSS.escape(definitionId)}"][data-layout-id="${CSS.escape(layoutId)}"]`,
      );
      target?.scrollIntoView({ block: "nearest", inline: "nearest" });
      select(
        target
          ? selectionFromElement(target)
          : { id: `inspector:${layoutId}`, layoutId, definitionId, contentId: "" },
      );
      return;
    }
    const { id, edit, caret } = destination;
    const block = paper.current?.querySelector<HTMLElement>(
      `[data-selectable][data-content-id="${CSS.escape(id)}"]`,
    );
    if (!block) return false;
    const target =
      edit && !block.hasAttribute("data-editable-field")
        ? (block.querySelector<HTMLElement>("[data-editable-field]") ?? block)
        : block;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      block: typeof caret === "object" ? "center" : "nearest",
      inline: "nearest",
    });
    const next = selectionFromElement(target);
    select(next);
    if (edit && target.hasAttribute("data-editable-field"))
      setEditing({ id: next.contentId, caret });
    return true;
  });
  useLayoutEffect(() => {
    if (!destination) return;
    // A split or paste creates a new node view. Focus it as soon as its DOM appears.
    const root = paper.current;
    const edit = "edit" in destination && destination.edit;
    if (edit && focusDestination(destination)) {
      setDestination(null);
      return;
    }
    const observer =
      edit && root
        ? new MutationObserver(() => {
            if (focusDestination(destination)) setDestination(null);
          })
        : null;
    if (root) observer?.observe(root, { childList: true, subtree: true });
    const frame = requestAnimationFrame(() => {
      focusDestination(destination);
      setDestination(null);
    });
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [destination]);
  const move: CanvasCommands["move"] = (source, target, position, section) => {
    if (mode === "template")
      updateTemplate((template) =>
        section
          ? {
              ...template,
              sections: reorder(
                template.sections,
                resume.sections.find((item) => item.id === source.contentId)?.key,
                resume.sections.find((item) => item.id === target)?.key,
                position,
              ),
            }
          : changeDefinition(template, source.definitionId, (definition) => ({
              ...definition,
              layout: moveLayout(definition.layout, source.layoutId, target, position),
            })),
      );
    else
      updateResume((resume) => ({
        ...resume,
        sections: moveSibling(resume.sections, source.contentId, target, position === "after"),
      }));
  };
  const add: CanvasCommands["add"] = (groupId, key) => {
    const parent = findContent(resume.sections, groupId);
    if (parent?.kind !== "group") return;
    const template = resume.template.document;
    const field = template.definitions
      .find((item) => item.id === parent.definitionId)
      ?.fields.find((item) => item.key === key);
    if (!field?.repeat) return;
    const child: ContentNode =
      field.type === "group" && field.definitionId
        ? blankGroup(template, field.definitionId, field.key, field.label)
        : {
            kind: "field",
            id: newIdentity(),
            key: field.key,
            label: field.label,
            factIds: [],
            value: blankValue(field.type === "group" ? "text" : field.type),
          };
    updateResume((resume) => ({
      ...resume,
      sections: mapContent(resume.sections, groupId, (node) =>
        node.kind === "group" ? { ...node, children: [...node.children, child] } : node,
      ),
    }));
    reveal(child.id, true);
  };
  const editList: CanvasCommands["editList"] = (id, values, caret = "end") => {
    const path = contentPath(resume.sections, id);
    const item = path.at(-1);
    const group = path.at(-2);
    if (item?.kind !== "field" || group?.kind !== "group") return;
    if (group.children.length - 1 + values.length > 1000) {
      setCommandError("This entry can hold up to 1,000 fields. Try a shorter list.");
      return;
    }
    const index = group.children.indexOf(item);
    const items = values.map((value, position) => ({
      ...item,
      value,
      id: position === 0 ? id : newIdentity(),
      factIds: position === 0 && populated(value) ? item.factIds : [],
    }));
    const children = group.children.toSpliced(index, 1, ...items);
    const next =
      items.at(-1) ??
      children.slice(0, index).findLast((child) => child.key === item.key) ??
      children.find((child) => child.key === item.key);
    setEditing(null);
    setCommandError(null);
    updateResume((resume) => ({
      ...resume,
      sections: mapContent(resume.sections, group.id, () => ({ ...group, children })),
    }));
    if (caret === "finish") reveal(next?.id ?? group.id);
    else reveal(next?.id ?? group.id, !!next, caret);
  };
  const remove = () => {
    if (mode === "template") {
      const changed = updateTemplate((template) =>
        selection.reduce(
          (current, item) =>
            removeTemplateNode(
              current,
              item.definitionId,
              item.layoutId,
              resume.sections.find((section) => section.id === item.contentId)?.key,
            ),
          template,
        ),
      );
      if (changed) notify("Template updated.", changed, "Undo removal");
    } else {
      const changed = updateResume((resume) => ({
        ...resume,
        sections: selection.reduce(
          (nodes, item) =>
            mapContent(nodes, item.contentId, (node) => {
              if (node.kind === "group") return null;
              const parent = contentPath(nodes, node.id).at(-2),
                field =
                  parent?.kind === "group"
                    ? resume.template.document.definitions
                        .find((definition) => definition.id === parent.definitionId)
                        ?.fields.find((field) => field.key === node.key)
                    : undefined;
              return field?.repeat
                ? null
                : { ...node, value: blankValue(node.value.kind), factIds: [] };
            }),
          resume.sections,
        ),
      }));
      if (changed) {
        const cleared =
          content?.kind === "field" &&
          changed.kind === "resume" &&
          findContent(changed.data.sections, content.id);
        const message =
          selection.length > 1
            ? `${selection.length} items removed.`
            : `${content?.label || "Selection"} ${cleared ? "cleared" : "removed"}.`;
        notify(message, changed, "Undo removal");
      }
    }
    setSelection([]);
    setEditing(null);
  };
  const selected = selection[0];
  const path = selected ? contentPath(resume.sections, selected.contentId) : [];
  const content = path.at(-1);
  const parent = path.at(-2);
  useEffect(() => {
    if (mode === "resume" && selected && !content && !destination) {
      setSelection([]);
      setEditing(null);
    }
  }, [mode, content, selected, destination]);
  const siblings =
    parent?.kind === "group"
      ? parent.children.filter((node) => node.key === content?.key)
      : resume.sections;
  const position = siblings.findIndex((node) => node.id === content?.id);
  const canDuplicate =
    mode === "resume" &&
    selection.length === 1 &&
    content &&
    parent?.kind === "group" &&
    hasValue(content) &&
    resume.template.document.definitions
      .find((item) => item.id === parent.definitionId)
      ?.fields.some((field) => field.key === content.key && field.repeat);
  function duplicate() {
    if (!canDuplicate || !content || parent?.kind !== "group") return;
    const copy = cloneContent(content);
    const children = parent.children.toSpliced(parent.children.indexOf(content) + 1, 0, copy);
    const sections = mapContent(resume.sections, parent.id, () => ({ ...parent, children }));
    const next = { ...resume, sections };
    try {
      parseResume(next);
    } catch {
      setCommandError("This copy would exceed the document limit. Try a smaller selection.");
      return;
    }
    const changed = updateResume(() => next);
    if (changed) {
      reveal(copy.id);
      notify(`${content.label || "Selection"} duplicated.`, changed, "Undo duplication");
    }
  }
  const moveBy = (direction: -1 | 1) => {
    const source = selection[0];
    if (!source) return;
    if (mode === "template") {
      const definition = resume.template.document.definitions.find(
        (item) => item.id === source.definitionId,
      );
      if (definition?.layout.id === source.layoutId) {
        const index = resume.sections.findIndex((section) => section.id === source.contentId);
        const target = index >= 0 ? resume.sections[index + direction] : undefined;
        if (target) move(source, target.id, direction < 0 ? "before" : "after", true);
        return;
      }
      const parent = definition ? layoutPath(definition.layout, source.layoutId).at(-2) : undefined;
      if (parent?.kind === "row" || parent?.kind === "column") {
        const target =
          parent.children[
            parent.children.findIndex((item) => item.id === source.layoutId) + direction
          ];
        if (target) move(source, target.id, direction < 0 ? "before" : "after", false);
      }
    } else {
      const target = siblings[position + direction];
      if (target && position !== -1) {
        move(source, target.id, direction < 0 ? "before" : "after", !parent);
        reveal(source.contentId);
      }
    }
  };
  const commands: CanvasCommands = {
    mode,
    resume,
    selection,
    editing,
    editList,
    notify,
    select,
    edit: setEditing,
    drag,
    move,
    add,
    setValue: (id, value, source) =>
      updateResume(
        (resume) => ({
          ...resume,
          sections: mapContent(resume.sections, id, (node) =>
            node.kind === "field"
              ? { ...node, value, factIds: populated(value) ? node.factIds : [] }
              : node,
          ),
        }),
        // The editing object is unique to this session, even when the same field reopens.
        source === "typing" && editing?.id === id ? editing : undefined,
      ),
  };
  return {
    draft,
    path,
    paper,
    reveal,
    revealLayout,
    canMoveUp: position > 0,
    canMoveDown: position !== -1 && position < siblings.length - 1,
    canDuplicate,
    duplicate,
    commandError,
    setCommandError,
    notice,
    notify,
    dismissNotice: () => setNotice(null),
    mode,
    resume,
    selection,
    setSelection,
    editing,
    setEditing,
    samples,
    setSamples,
    commands,
    updateTemplate,
    updateResume,
    remove,
    moveBy,
    suggestionTarget,
    setSuggestionTarget,
    selected,
    content,
  };
}
function reorder<T extends { key: string }>(
  items: T[],
  source: string | undefined,
  target: string | undefined,
  position: "before" | "after",
) {
  const node = items.find((item) => item.key === source);
  if (!node || source === target || !items.some((item) => item.key === target)) return items;
  const next = items.filter((item) => item !== node);
  next.splice(
    next.findIndex((item) => item.key === target) + Number(position === "after"),
    0,
    node,
  );
  return next;
}
export type EditorController = ReturnType<typeof useEditorController>;
