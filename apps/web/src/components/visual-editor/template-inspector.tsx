import {
  changeDefinition,
  changeLayout,
  type EntryDefinition,
  type LayoutNode,
  layoutPath,
  type TemplateField,
  type VisualStyle,
} from "@river/domain/workspace";
import { ArrowDown, ArrowUp, ChevronRight, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { layoutName, TemplateStructure } from "./template-structure";
import { settingClass, TemplateStyle } from "./template-style";
import type { EditorController } from "./use-editor-controller";

function NodeProperties({
  controller: c,
  definition,
  node,
}: {
  controller: EditorController;
  definition: EntryDefinition;
  node: LayoutNode;
}) {
  const [blank, setBlank] = useState(false);
  const field =
    node.kind === "field"
      ? definition.fields.find((field) => field.key === node.fieldKey)
      : undefined;
  const change = (update: (node: LayoutNode) => LayoutNode) =>
    c.updateTemplate(
      (template) =>
        changeDefinition(template, definition.id, (item) => ({
          ...item,
          layout: changeLayout(item.layout, node.id, update),
        })),
      `label:${node.id}`,
    );
  const updateField = (patch: Partial<TemplateField>) =>
    c.updateTemplate(
      (template) =>
        changeDefinition(template, definition.id, (item) => ({
          ...item,
          fields: item.fields.map((item) => (item.id === field?.id ? { ...item, ...patch } : item)),
        })),
      `field:${node.id}:${Object.keys(patch).join()}`,
    );
  if (node.kind === "column") return null;
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="text-[13px] font-semibold">
        {field ? "Field settings" : node.kind === "row" ? "Punctuation" : "Label"}
      </h3>
      {node.kind === "literal" && (
        <>
          <label className="block text-xs">
            Template label
            <input
              className={settingClass}
              maxLength={2000}
              value={node.text}
              onChange={(event) =>
                change((node) =>
                  node.kind === "literal" ? { ...node, text: event.target.value } : node,
                )
              }
            />
          </label>
          <label className="block text-xs">
            Only show with
            <select
              className={settingClass}
              value={node.whenField ?? ""}
              onChange={(event) =>
                change((node) =>
                  node.kind === "literal"
                    ? { ...node, whenField: event.target.value || undefined }
                    : node,
                )
              }
            >
              <option value="">Always</option>
              {definition.fields.map((field) => (
                <option key={field.id} value={field.key}>
                  {field.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {node.kind === "row" && (
        <label className="block text-xs">
          Separator between populated fields
          <input
            className={settingClass}
            maxLength={80}
            value={node.separator ?? ""}
            placeholder="e.g. –"
            onChange={(event) =>
              change((node) =>
                node.kind === "row" ? { ...node, separator: event.target.value } : node,
              )
            }
          />
        </label>
      )}
      {field && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {field.repeat ? "Repeating " : ""}
            {field.type} · {field.key}
          </p>
          <label className="block text-xs">
            Display label
            <input
              className={settingClass}
              maxLength={240}
              value={blank ? "" : field.label}
              onBlur={() => setBlank(false)}
              onChange={(event) => {
                setBlank(!event.target.value.trim());
                if (event.target.value.trim()) updateField({ label: event.target.value });
              }}
            />
          </label>
          {field.type !== "group" && (
            <div className="grid grid-cols-2 gap-2">
              {(["prefix", "suffix"] as const).map((key) => (
                <label key={key} className="text-xs">
                  {key === "prefix" ? "Prefix" : "Suffix"}
                  <input
                    className={settingClass}
                    maxLength={200}
                    value={field[key]}
                    onChange={(event) => updateField({ [key]: event.target.value })}
                  />
                </label>
              ))}
            </div>
          )}
          {field.type !== "group" && field.repeat && (
            <label className="block text-xs">
              Between items
              <input
                className={settingClass}
                maxLength={80}
                value={field.separator}
                onChange={(event) => updateField({ separator: event.target.value })}
              />
            </label>
          )}
          {field.type === "date" && (
            <label className="block text-xs">
              Date format
              <select
                className={settingClass}
                value={field.dateFormat}
                onChange={(event) => {
                  const format = event.target.value;
                  if (format === "short" || format === "long" || format === "numeric")
                    updateField({ dateFormat: format });
                }}
              >
                <option value="short">Jan 2024</option>
                <option value="long">January 2024</option>
                <option value="numeric">2024-01</option>
              </select>
            </label>
          )}
          <label className="flex gap-2 text-xs">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(event) => updateField({ required: event.target.checked })}
            />
            Warn when empty
          </label>
        </div>
      )}
    </section>
  );
}

export function TemplateInspector({ controller: c }: { controller: EditorController }) {
  const template = c.resume.template.document;
  const definition =
    template.definitions.find((item) => item.id === c.selected?.definitionId) ??
    template.definitions[0];
  if (!definition) return null;
  const path = layoutPath(definition.layout, c.selected?.layoutId ?? definition.layout.id);
  const node = path.at(-1) ?? definition.layout;
  const items = c.selection.flatMap((item) => {
    const source = template.definitions.find((d) => d.id === item.definitionId);
    const target = source && layoutPath(source.layout, item.layoutId).at(-1);
    return target ? [{ definitionId: item.definitionId, node: target }] : [];
  });
  if (!items.length) items.push({ definitionId: definition.id, node });
  const multi = items.length > 1;
  const select = (id: string) => c.revealLayout(definition.id, id);
  const style = (patch: VisualStyle | null) =>
    c.updateTemplate(
      (template) =>
        items.reduce(
          (template, item) =>
            changeDefinition(template, item.definitionId, (definition) => ({
              ...definition,
              layout: changeLayout(definition.layout, item.node.id, (node) => ({
                ...node,
                style: patch ? { ...node.style, ...patch } : {},
              })),
            })),
          template,
        ),
      patch ? `style:${items.map((item) => item.node.id).join()}:${Object.keys(patch).join()}` : "",
    );
  const parent = path.at(-2);
  const siblings = parent && "children" in parent ? parent.children : null;
  const index = siblings
    ? siblings.findIndex((item) => item.id === node.id)
    : c.resume.sections.findIndex((item) => item.id === c.selected?.contentId);
  const count = siblings?.length ?? c.resume.sections.length;
  const removeLabel = multi
    ? "Delete selected items"
    : !parent
      ? "Remove section"
      : "children" in node
        ? "Unwrap container"
        : node.kind === "literal"
          ? "Delete label"
          : "Delete field";
  const title = multi ? `${items.length} items` : layoutName(node, definition);
  return (
    <aside className="visual-inspector template-inspector" aria-label="Template controls">
      <div className="space-y-3 px-5 pt-5">
        <label className="block text-xs text-muted-foreground">
          Entry structure
          <select
            className={`${settingClass} text-foreground`}
            aria-label="Entry structure"
            value={definition.id}
            onChange={(event) => {
              const next = template.definitions.find((item) => item.id === event.target.value);
              if (next) c.revealLayout(next.id, next.layout.id);
            }}
          >
            {template.definitions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {!multi && path.length > 1 && (
          <nav
            className="flex items-center text-xs text-muted-foreground"
            aria-label="Selection breadcrumbs"
          >
            {path.slice(0, -1).map((item) => (
              <span key={item.id} className="flex min-w-0 items-center">
                <button
                  type="button"
                  className="truncate py-0.5 hover:text-primary hover:underline"
                  onClick={() => select(item.id)}
                >
                  {layoutName(item, definition)}
                </button>
                <ChevronRight className="mx-1 size-3 shrink-0" />
              </span>
            ))}
          </nav>
        )}
        <div className="flex min-w-0 items-center justify-between gap-1">
          <h2 className="min-w-0 truncate text-[22px] font-medium" title={title}>
            {title}
          </h2>
          <div className="flex shrink-0">
            {!multi && index !== -1 && count > 1 && (
              <>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Move up"
                  title="Move up"
                  onClick={() => c.moveBy(-1)}
                  disabled={index <= 0}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Move down"
                  title="Move down"
                  onClick={() => c.moveBy(1)}
                  disabled={index >= count - 1}
                >
                  <ArrowDown />
                </Button>
              </>
            )}
            {c.selected && (multi || parent || index >= 0) && (
              <Button
                size="icon-sm"
                variant="ghost"
                title={removeLabel}
                aria-label={removeLabel}
                className="hover:bg-destructive/10 hover:text-destructive"
                onClick={c.remove}
              >
                <Trash2 />
              </Button>
            )}
            {multi && (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Clear selection"
                onClick={() => c.setSelection([])}
              >
                <X />
              </Button>
            )}
          </div>
        </div>
      </div>
      <Tabs defaultValue="style" className="mt-3 min-h-0 gap-0">
        <TabsList className="mx-5 w-auto shrink-0" aria-label="Template settings">
          <TabsTrigger value="style" className="text-[13px]">
            Style
          </TabsTrigger>
          <TabsTrigger value="structure" className="text-[13px]">
            Structure
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="style"
          key={node.id}
          className="min-h-0 space-y-4 overflow-auto px-5 py-4"
        >
          <TemplateStyle
            values={items.map((item) => item.node.style)}
            container={items.some((item) => "children" in item.node)}
            onChange={style}
            onReset={() => style(null)}
          />
          {!multi && <NodeProperties controller={c} definition={definition} node={node} />}
        </TabsContent>
        <TabsContent value="structure" className="min-h-0 overflow-auto px-5 py-4">
          <TemplateStructure
            controller={c}
            definition={definition}
            node={node}
            select={select}
            key={definition.id}
          />
        </TabsContent>
      </Tabs>
    </aside>
  );
}
