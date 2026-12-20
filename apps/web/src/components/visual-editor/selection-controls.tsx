import { type ContentGroup, hasValue } from "@river/domain/workspace";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  CopyPlus,
  Eraser,
  PencilLine,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { entryName, entryTitle } from "./content-labels";
import { SaveContent } from "./save-content";
import type { EditorController } from "./use-editor-controller";

export function SelectionControls({
  controller: c,
  notify,
}: {
  controller: EditorController;
  notify: (message: string) => void;
}) {
  const current = c.content;
  if (!current) return null;
  const ancestors = c.path.slice(0, -1).filter((item) => item.kind === "group");
  const parent = ancestors.at(-1);
  const target = current.kind === "group" ? current : parent;
  const fields =
    c.resume.template.document.definitions.find(
      (definition) => definition.id === target?.definitionId,
    )?.fields ?? [];
  const repeat = fields.filter((field) => field.repeat);
  const multiple = c.selection.length > 1;
  const clear =
    !multiple && current.kind === "field" && !repeat.some((field) => field.key === current.key);
  const populated = hasValue(current);
  const nameOf = (group: ContentGroup) => (group === c.path[0] ? group.label : entryName(group));
  const title = multiple
    ? `${c.selection.length} blocks`
    : current.kind === "group"
      ? nameOf(current)
      : current.label;
  const removeLabel = clear
    ? "Clear field"
    : multiple
      ? "Remove selected blocks"
      : `Remove ${current.label.toLowerCase()}`;
  return (
    <section className="space-y-2.5 border-b px-5 py-4" aria-label="Selection">
      {!multiple && ancestors.length > 0 && (
        <nav
          aria-label="Selected block location"
          className="flex items-center text-xs text-muted-foreground"
        >
          {ancestors.slice(-2).map((item) => (
            <span key={item.id} className="flex min-w-0 items-center">
              <button
                type="button"
                className="truncate py-0.5 hover:text-primary hover:underline"
                onClick={() => c.reveal(item.id)}
              >
                {nameOf(item)}
              </button>
              <ChevronRight className="mx-1 size-3 shrink-0" />
            </span>
          ))}
        </nav>
      )}
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-[22px] font-medium" title={title}>
          {title}
        </h2>
        <div className="flex shrink-0 items-center">
          {c.canDuplicate && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Duplicate ${current.label.toLowerCase()}`}
              title={`Duplicate ${current.label.toLowerCase()} (⌘/Ctrl+D)`}
              onClick={c.duplicate}
            >
              <CopyPlus />
            </Button>
          )}
          {!multiple && current.kind === "field" && (
            <Button
              className={c.editing ? "invisible" : undefined}
              size="icon-sm"
              variant="ghost"
              title="Edit field (Enter)"
              aria-label="Edit field"
              onClick={() => c.reveal(current.id, true)}
            >
              <PencilLine />
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Clear selection"
            title="Clear selection"
            onClick={() => c.setSelection([])}
          >
            <X />
          </Button>
        </div>
      </div>
      <div className="flex items-center gap-0.5">
        {!multiple && (
          <>
            <Button
              variant="ghost"
              className="mr-auto -ml-2 px-2 text-primary"
              size="sm"
              title={`Suggestions for ${current.label}`}
              onClick={() => c.setSuggestionTarget(current.id)}
            >
              <Sparkles /> Suggestions
            </Button>
            {(c.canMoveUp || c.canMoveDown) && (
              <>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Move up"
                  title="Move up (Alt ↑)"
                  disabled={!c.canMoveUp}
                  onClick={() => c.moveBy(-1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Move down"
                  title="Move down (Alt ↓)"
                  disabled={!c.canMoveDown}
                  onClick={() => c.moveBy(1)}
                >
                  <ArrowDown />
                </Button>
              </>
            )}
            {populated && (
              <SaveContent
                key={current.id}
                block={current}
                parent={parent}
                name={
                  current.kind === "group" && parent
                    ? entryTitle(current)
                    : current.kind === "field" && parent
                      ? `${parent === c.path[0] ? parent.label : entryTitle(parent)} · ${title}`
                      : title
                }
                onSaved={notify}
              />
            )}
          </>
        )}
        {(!clear || populated) && (
          <Button
            variant="ghost"
            size={multiple ? "sm" : "icon-sm"}
            title={removeLabel}
            aria-label={removeLabel}
            className="hover:bg-destructive/10 hover:text-destructive"
            onClick={c.remove}
          >
            {clear ? <Eraser /> : <Trash2 />}
            {multiple && removeLabel}
          </Button>
        )}
      </div>
      {!multiple &&
        target &&
        repeat.map((field) => (
          <Button
            key={field.id}
            variant="outline"
            className="w-full"
            size="sm"
            onClick={() => c.commands.add(target.id, field.key)}
          >
            <Plus /> Add {field.label.toLowerCase()}
          </Button>
        ))}
    </section>
  );
}
