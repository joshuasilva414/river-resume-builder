import { newIdentity } from "@river/domain/workspace";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { useRecordCommands } from "~/components/workspace/queries";
import { getWorkspaceRecord } from "~/server/workspace";
import { rename } from "./editor-header";
import type { EditorPayload } from "./use-draft";
import type { EditorController } from "./use-editor-controller";
import { ResumeComparison } from "./version-review";

export function ConflictNotice({
  id,
  controller: c,
}: {
  id: string;
  controller: EditorController;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { save } = useRecordCommands();
  const pending = useRef<{ id: string; snapshot: EditorPayload } | null>(null);
  const kind = c.mode;
  const latest = useQuery({
    queryKey: ["workspace", kind, id, "conflict"],
    enabled: open,
    gcTime: 0,
    queryFn: async () => {
      const result = await getWorkspaceRecord({ data: { kind, id } });
      if (!result.ok) throw Error(result.error.title);
      const record = result.value;
      if (record.kind !== kind) throw Error("This document is no longer available.");
      return record;
    },
  });
  const copy = async () => {
    const snapshot = c.draft.payload;
    const copyId = pending.current?.snapshot === snapshot ? pending.current.id : newIdentity();
    pending.current = { id: copyId, snapshot };
    setError(null);
    try {
      await save.mutateAsync({
        id: copyId,
        revision: 0,
        idempotencyKey: newIdentity(),
        payload: rename(snapshot, `${snapshot.data.name.slice(0, 235)} copy`),
      });
      if (c.draft.finishCopy(snapshot)) {
        window.location.assign(`/${kind === "template" ? "templates" : "resumes"}/${copyId}`);
      } else {
        setError(
          "Copy saved. You made more edits while it was saving. Save another copy to include them.",
        );
      }
    } catch {
      setError("Couldn’t save a copy. Your edits are still in this tab. Try again.");
    }
  };
  const accept = () => {
    if (!latest.data) return;
    const next = c.draft.acceptRevision(latest.data);
    c.setSelection([]);
    c.setEditing(null);
    c.setSuggestionTarget(null);
    c.notify("Saved draft loaded.", next, "Undo");
  };
  const saveCopy = (
    <Button size="sm" onClick={() => void copy()} disabled={save.isPending}>
      {save.isPending ? "Saving copy…" : "Save a separate copy"}
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-b bg-amber-50 px-5 py-2 text-[13px] text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <p role="alert">
        {error ?? "A newer draft was saved elsewhere. Your changes are still in this tab."}
      </p>
      <Dialog open={open} onOpenChange={setOpen}>
        <div className="flex gap-2">
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost" disabled={save.isPending}>
              {kind === "resume" ? "Compare changes" : "Review changes"}
            </Button>
          </DialogTrigger>
          {saveCopy}
        </div>
        <DialogContent className="max-h-[88dvh] overflow-y-auto lg:grid-rows-[auto_minmax(0,1fr)_auto] lg:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Which draft do you want to keep?</DialogTitle>
            <DialogDescription>
              Save a copy to keep both drafts. Using the saved draft replaces the changes in this
              tab.
            </DialogDescription>
          </DialogHeader>
          {latest.isPending ? (
            <p role="status">Loading the latest draft…</p>
          ) : latest.error ? (
            <p role="alert">{latest.error.message}</p>
          ) : latest.data.kind === "resume" ? (
            <ResumeComparison current={c.resume} saved={latest.data.data} />
          ) : (
            <p className="text-sm">
              Your template was based on revision {c.draft.revision}. The latest saved template is “
              {latest.data.data.name}” (revision {latest.data.revision}).
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!latest.data || latest.isFetching || !!latest.error || save.isPending}
              onClick={accept}
            >
              Use saved draft
            </Button>
            {saveCopy}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
