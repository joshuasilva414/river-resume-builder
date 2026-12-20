import {
  contentResolver,
  type InsertionSource,
  type InsertionTarget,
  insertionTargets,
  parseResume,
  planInsertion,
} from "@river/domain/workspace";
import { ArrowRight, Eye, Plus, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { inputClass } from "~/components/workspace/value-input";
import { contentText, entryTitle } from "./content-labels";
import { ReadingBlock } from "./document-reader";
import { useDialogFocus } from "./editor-keys";
import { FieldMapping } from "./field-mapping";
import type { EditorController } from "./use-editor-controller";

export type ReviewSource = InsertionSource & { name: string };

function targetName({ group, path, nodes }: InsertionTarget) {
  if (path.length)
    return [path[0]?.label, ...path.slice(1).map(entryTitle), entryTitle(group)].join(" / ");
  const adding = nodes.filter((node) => node.kind === "group").length;
  return adding
    ? `${group.label} · ${adding} new ${adding === 1 ? "entry" : "entries"}`
    : group.label;
}

function InsertionPreview({
  target,
  plan,
}: {
  target: InsertionTarget;
  plan: ReturnType<typeof planInsertion>;
}) {
  const { incoming, duplicates, replaced } = plan;
  const resolver = contentResolver(plan.next.template.document);
  const preview = resolver.resolveGroup(
    { ...target.group, children: incoming.length ? incoming : duplicates },
    target.definition.id,
  );
  return (
    <div className="space-y-4 py-4 [overflow-wrap:anywhere]">
      {preview && <ReadingBlock node={preview} />}
      {replaced.length > 0 && (
        <div className="space-y-2 border-t pt-3 text-[13px] leading-5 text-muted-foreground">
          <p className="font-medium text-foreground">
            {replaced.length === 1 ? "Original saved in Unused" : "Originals saved in Unused"}
          </p>
          {replaced.map((item) => (
            <p key={item.id}>
              <span className="font-medium">{item.label}</span> · {contentText(item)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function InsertReview({
  source,
  controller: c,
  onClose,
  onInsert,
}: {
  source: ReviewSource;
  controller: EditorController;
  onClose: () => void;
  onInsert: () => void;
}) {
  const [snapshot] = useState(c.resume);
  const dialogFocus = useDialogFocus();
  const [{ targets, suggested }] = useState(() => {
    const group = c.path.findLast((node) => node.kind === "group");
    return insertionTargets(snapshot, source, group?.id);
  });
  const [targetId, setTargetId] = useState(suggested?.group.id ?? "");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [adjust, setAdjust] = useState(false);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = targets.find((item) => item.group.id === targetId);
  const plan = useMemo(
    () => target && planInsertion(snapshot, source, target, fields, includeDuplicates),
    [snapshot, source, target, fields, includeDuplicates],
  );
  const duplicate = plan?.duplicates[0];
  const canPreview = !!plan?.incoming.length || !!duplicate;
  const matching = adjust || !canPreview;
  const insert = () => {
    const first = plan?.incoming[0];
    if (!target || !plan || !first) return;
    if (c.resume !== snapshot) {
      setError("The draft changed. Close this preview and try again.");
      return;
    }
    try {
      parseResume(plan.next);
    } catch {
      setError(
        "This would exceed the résumé’s size or nesting limits. Try fewer items or a different destination.",
      );
      return;
    }
    const changed = c.updateResume(() => plan.next);
    c.reveal(first.id);
    c.notify(
      `Inserted into ${target.path.length ? entryTitle(target.group) : target.group.label}.`,
      changed,
      "Undo insertion",
    );
    onInsert();
  };
  const merging = (source.entries?.length ?? 0) > 1 && !!target?.path.length;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        {...dialogFocus}
        className="max-h-[88dvh] grid-rows-[auto_auto_minmax(0,1fr)_auto] sm:max-w-[620px]"
      >
        <DialogHeader>
          <DialogTitle className="text-2xl font-medium">Insert content</DialogTitle>
          <DialogDescription className="break-words pr-4">{source.name}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3">
          <label className="grid min-w-0 gap-2 text-[13px] font-medium">
            Destination
            <select
              aria-label="Destination"
              className={`${inputClass} min-w-0 font-normal`}
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value);
                setFields({});
                setAdjust(false);
                setIncludeDuplicates(false);
                setError(null);
              }}
            >
              <option value="">Choose a section or entry…</option>
              {targets.map((item) => (
                <option key={item.group.id} value={item.group.id}>
                  {targetName(item)}
                </option>
              ))}
            </select>
          </label>
          {target && (
            <div className="flex items-center justify-between text-[13px] font-medium">
              {matching
                ? "Match fields"
                : plan?.incoming.length
                  ? "Preview"
                  : "Already on the page"}
              {canPreview && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="-mr-2.5 text-primary"
                  onClick={() => setAdjust(!matching)}
                >
                  {matching ? (
                    <>
                      <Eye /> Show preview
                    </>
                  ) : (
                    <>
                      <SlidersHorizontal /> Adjust matches
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
        </div>
        <div key={`${targetId}-${matching}`} className="min-h-0 overflow-y-auto border-y px-1">
          {target && plan ? (
            matching ? (
              <FieldMapping
                nodes={target.nodes}
                definition={target.definition}
                template={snapshot.template.document}
                mapping={fields}
                onChange={(next) => {
                  setFields(next);
                  setAdjust(true);
                  setIncludeDuplicates(false);
                  setError(null);
                }}
              />
            ) : (
              <InsertionPreview target={target} plan={plan} />
            )
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              {targets.length
                ? "Choose a destination to match these fields."
                : "Add a section to your résumé before inserting content."}
            </p>
          )}
        </div>
        <div className="space-y-3">
          {plan && (
            <div className="space-y-2 text-[13px] text-muted-foreground" role="status">
              {merging && <p>Facts from different contexts will go into the same entry.</p>}
              {duplicate && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={includeDuplicates}
                      onChange={(e) => setIncludeDuplicates(e.target.checked)}
                    />
                    {plan.duplicates.length > 1
                      ? `Include ${plan.duplicates.length} matching items again`
                      : "Include matching content again"}
                  </label>
                  <button
                    type="button"
                    className="font-medium text-primary hover:underline"
                    onClick={() => {
                      onClose();
                      c.reveal(duplicate.id);
                    }}
                  >
                    Show on page
                  </button>
                </div>
              )}
              {matching && !!plan.replaced.length && (
                <p>
                  {plan.replaced.length === 1
                    ? "The original will move"
                    : `${plan.replaced.length} originals will move`}{" "}
                  to Unused.
                </p>
              )}
              {!!plan.unused.length && !!plan.incoming.length && (
                <p>
                  {plan.unused.length}{" "}
                  {plan.unused.length === 1 ? "item will stay" : "items will stay"} in Unused.
                </p>
              )}
              {!canPreview && (
                <p>Match at least one populated field, or choose another destination.</p>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!plan?.incoming.length} onClick={insert}>
              {plan?.replaced.length ? (
                <>
                  <ArrowRight /> Replace and keep{" "}
                  {plan.replaced.length === 1 ? "original" : "originals"}
                </>
              ) : (
                <>
                  <Plus /> Insert content
                </>
              )}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
