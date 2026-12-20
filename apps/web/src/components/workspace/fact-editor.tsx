import {
  blankValue,
  type CandidateFact,
  candidateFactSchema,
  type FactContext,
  newIdentity,
  populated,
  valueKindSchema,
} from "@river/domain/workspace";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useRecordCommands } from "./queries";
import { inputClass, ValueInput } from "./value-input";

export type FactDraft = { fact: CandidateFact; revision: number };

export function FactEditor(
  props: {
    initial: FactDraft;
    contexts: FactContext[];
    close: () => void;
  } & ({ removed: (id: string) => void } | { preview: (fact: CandidateFact) => void }),
) {
  const { initial, contexts, close } = props;
  const isPreview = "preview" in props;
  const [fact, setFact] = useState(initial.fact);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const { save, remove } = useRecordCommands();
  const busy = save.isPending || remove.isPending;
  const submit = async () => {
    const parsed = candidateFactSchema.safeParse({
      ...fact,
      label: fact.label.trim(),
      key:
        initial.revision || isPreview
          ? fact.key
          : fact.label.trim().toLowerCase().replace(/\W+/g, "-").slice(0, 160) || "detail",
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the label and value.");
      return;
    }
    if (!populated(parsed.data.value)) {
      setError("Enter a value before saving this fact.");
      return;
    }
    if (isPreview) {
      props.preview(parsed.data);
      close();
      return;
    }
    try {
      await save.mutateAsync({
        id: fact.id,
        revision: initial.revision,
        idempotencyKey: newIdentity(),
        payload: { kind: "fact", data: parsed.data },
      });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save fact.");
    }
  };
  const deleteFact = async () => {
    if (isPreview) return;
    try {
      await remove.mutateAsync({ id: fact.id, revision: initial.revision, kind: "fact" });
      props.removed(fact.id);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to move this fact to Trash.");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="font-serif text-3xl font-normal">
            {isPreview ? "Review fact" : initial.revision ? "Edit fact" : "New fact"}
          </DialogTitle>
          <DialogDescription>
            {isPreview
              ? "Changes stay in the preview until you import your selection."
              : "Existing résumés and reusable content keep their copies."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && !confirming) void submit();
          }}
          className="space-y-5"
        >
          <fieldset disabled={busy || confirming} className="min-w-0 space-y-4">
            <label className="block text-sm">
              Label
              <input
                required
                maxLength={240}
                className={`${inputClass} mt-1`}
                value={fact.label}
                onChange={(e) => setFact({ ...fact, label: e.target.value })}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="min-w-0 text-sm">
                Type
                <select
                  className={`${inputClass} mt-1`}
                  value={fact.value.kind}
                  onChange={(e) => {
                    const kind = valueKindSchema.parse(e.target.value);
                    setFact({
                      ...fact,
                      value:
                        kind === initial.fact.value.kind ? initial.fact.value : blankValue(kind),
                    });
                  }}
                >
                  {valueKindSchema.options.map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 text-sm">
                Context
                <select
                  className={`${inputClass} mt-1`}
                  value={fact.contextId ?? ""}
                  onChange={(e) => setFact({ ...fact, contextId: e.target.value || null })}
                >
                  <option value="">Ungrouped</option>
                  {contexts.map((context) => (
                    <option key={context.id} value={context.id}>
                      {context.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="text-sm">
              <p className="mb-1">Value</p>
              <ValueInput value={fact.value} onChange={(value) => setFact({ ...fact, value })} />
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {confirming ? (
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => void deleteFact()}
              >
                Move to Trash
              </Button>
            </DialogFooter>
          ) : (
            <DialogFooter>
              {!isPreview && !!initial.revision && (
                <Button
                  type="button"
                  variant="ghost"
                  className="sm:mr-auto"
                  disabled={busy}
                  onClick={() => setConfirming(true)}
                >
                  Remove fact
                </Button>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {isPreview ? "Apply to preview" : save.isPending ? "Saving…" : "Save fact"}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
