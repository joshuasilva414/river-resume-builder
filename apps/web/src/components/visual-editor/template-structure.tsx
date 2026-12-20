import {
  addLayout,
  addTemplateField,
  changeDefinition,
  type EntryDefinition,
  emptyDefinition,
  type LayoutNode,
  layoutPath,
  moveLayout,
  newIdentity,
  type TemplateField,
  valueKindSchema,
} from "@river/domain/workspace";
import { Columns2, Plus, Rows2, Tag, Type } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { settingClass } from "./template-style";
import type { EditorController } from "./use-editor-controller";

const icons = { row: Columns2, column: Rows2, literal: Tag, field: Type };

export function layoutName(node: LayoutNode, definition: EntryDefinition) {
  switch (node.kind) {
    case "field":
      return definition.fields.find((field) => field.key === node.fieldKey)?.label ?? node.fieldKey;
    case "literal":
      return node.text || "Label";
    case "row":
      return "Row";
    case "column":
      return "Column";
  }
}

function LayoutTree({
  node,
  definition,
  depth = 0,
  selected,
  onSelect,
}: {
  node: LayoutNode;
  definition: EntryDefinition;
  depth?: number;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const Icon = icons[node.kind];
  const name = layoutName(node, definition);
  return (
    <div>
      <button
        type="button"
        title={name}
        aria-pressed={selected === node.id}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => onSelect(node.id)}
      >
        <Icon className="size-3.5 shrink-0 opacity-70" />
        <span className="truncate">{name}</span>
      </button>
      {"children" in node &&
        node.children.map((child) => (
          <LayoutTree
            key={child.id}
            node={child}
            definition={definition}
            depth={depth + 1}
            selected={selected}
            onSelect={onSelect}
          />
        ))}
    </div>
  );
}

function containers(root: LayoutNode): LayoutNode[] {
  return "children" in root ? [root, ...root.children.flatMap(containers)] : [];
}

function fieldKey(label: string, fields: TemplateField[]) {
  const [first = "", ...words] = label.match(/[\p{L}\p{N}]+/gu) ?? [];
  const key =
    (
      first.charAt(0).toLowerCase() +
      first.slice(1) +
      words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")
    ).slice(0, 150) || "field";
  let candidate = key;
  for (let i = 2; fields.some((field) => field.key === candidate); i++) candidate = `${key}_${i}`;
  return candidate;
}

export function TemplateStructure({
  controller: c,
  definition,
  node,
  select,
}: {
  controller: EditorController;
  definition: EntryDefinition;
  node: LayoutNode;
  select: (id: string) => void;
}) {
  const [newField, setNewField] = useState(false);
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<TemplateField["type"]>("text");
  const [repeat, setRepeat] = useState(false);
  const [nested, setNested] = useState("");
  const parent = "children" in node ? node : layoutPath(definition.layout, node.id).at(-2);
  const template = c.resume.template.document;
  const insert = (
    update: (definition: EntryDefinition) => EntryDefinition,
    created?: EntryDefinition,
  ) => {
    if (!parent) return;
    const changed = c.updateTemplate((template) =>
      changeDefinition(
        created ? { ...template, definitions: [...template.definitions, created] } : template,
        definition.id,
        update,
      ),
    );
    if (changed?.kind !== "template") return;
    const updated = changed.data.definitions.find((item) => item.id === definition.id);
    const container = updated && layoutPath(updated.layout, parent.id).at(-1);
    const child = container && "children" in container && container.children.at(-1);
    if (child) select(child.id);
    setNewField(false);
    setLabel("");
  };
  return (
    <div className="space-y-4">
      <div className="visual-tree">
        <LayoutTree
          node={definition.layout}
          definition={definition}
          selected={node.id}
          onSelect={select}
        />
      </div>
      {parent && "children" in parent && (
        <div className="space-y-2">
          <h3 className="text-[13px] font-semibold">Add to {parent.kind}</h3>
          <div className="grid grid-cols-2 gap-2">
            {(["row", "column", "literal"] as const).map((kind) => {
              const Icon = icons[kind];
              return (
                <Button
                  key={kind}
                  size="sm"
                  variant="outline"
                  onClick={() => insert((item) => addLayout(item, parent.id, kind))}
                >
                  <Icon /> {kind === "literal" ? "Label" : kind === "row" ? "Row" : "Column"}
                </Button>
              );
            })}
            <Button
              size="sm"
              variant="outline"
              aria-expanded={newField}
              onClick={() => setNewField(!newField)}
            >
              <Plus /> Field
            </Button>
          </div>
          {newField && (
            <form
              className="space-y-3 rounded-lg border p-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!label.trim()) return;
                const created =
                  kind === "group" && !nested ? emptyDefinition(label.trim()) : undefined;
                const field: TemplateField = {
                  id: newIdentity(),
                  key: fieldKey(label, definition.fields),
                  label: label.trim(),
                  type: kind,
                  repeat,
                  required: false,
                  prefix: "",
                  suffix: "",
                  separator: "",
                  dateFormat: "short",
                  ...(kind === "group" ? { definitionId: created?.id ?? nested } : {}),
                };
                insert((item) => addTemplateField(item, field, parent.id), created);
              }}
            >
              <label className="block text-xs">
                Field label
                <input
                  required
                  maxLength={150}
                  className={settingClass}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </label>
              <label className="block text-xs">
                Data type
                <select
                  className={settingClass}
                  value={kind}
                  onChange={(event) => {
                    const value = event.target.value;
                    setKind(value === "group" ? value : valueKindSchema.parse(value));
                  }}
                >
                  {[...valueKindSchema.options, "group"].map((kind) => (
                    <option key={kind} value={kind}>
                      {kind === "group"
                        ? "Nested entry"
                        : kind.charAt(0).toUpperCase() + kind.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              {kind === "group" && (
                <select
                  aria-label="Nested entry layout"
                  className={settingClass}
                  value={nested}
                  onChange={(e) => setNested(e.target.value)}
                >
                  <option value="">New entry structure</option>
                  {template.definitions
                    .filter((item) => item.id !== definition.id)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                </select>
              )}
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={repeat}
                  onChange={(e) => setRepeat(e.target.checked)}
                />
                Allow multiple values
              </label>
              <Button size="sm" type="submit" disabled={!label.trim()}>
                Add field
              </Button>
            </form>
          )}
        </div>
      )}
      {node.id !== definition.layout.id && (
        <label className="block text-xs">
          Move into
          <select
            aria-label="Move into container"
            className={settingClass}
            value=""
            onChange={(event) => {
              const target = event.target.value;
              if (target)
                c.updateTemplate((template) =>
                  changeDefinition(template, definition.id, (item) => ({
                    ...item,
                    layout: moveLayout(item.layout, node.id, target, "inside"),
                  })),
                );
            }}
          >
            <option value="">Choose a container…</option>
            {containers(definition.layout)
              .filter((item) => !layoutPath(node, item.id).length)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {layoutPath(definition.layout, item.id)
                    .map((item) => layoutName(item, definition))
                    .join(" / ")}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  );
}
