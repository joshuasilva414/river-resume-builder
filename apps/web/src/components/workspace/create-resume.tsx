import { blankResume, newIdentity, type Resume, standardTemplate } from "@river/domain/workspace";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { loadTemplate, useDocuments, useRecordCommands } from "./queries";
import { inputClass } from "./value-input";

export function CreateResume({
  job,
  disabled,
}: {
  job?: NonNullable<Resume["job"]>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) setOpen(value);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" disabled={disabled}>
          <Plus />
          {job ? "Create résumé" : "New résumé"}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="font-serif text-3xl font-normal">New résumé</DialogTitle>
          <DialogDescription>
            {job
              ? "Start with the saved job description and a copy of your template."
              : "Your résumé keeps its own copy of the layout. You can switch templates later."}
          </DialogDescription>
        </DialogHeader>
        <ResumeForm job={job} busy={busy} setBusy={setBusy} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ResumeForm({
  job,
  busy,
  setBusy,
  close,
}: {
  job: Resume["job"] | undefined;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  close: () => void;
}) {
  const templates = useDocuments("template");
  const { save } = useRecordCommands();
  const [name, setName] = useState(job?.title ?? "");
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState<string>();
  const templateId = selected ?? templates.data?.[0]?.id;
  const createStarter = async () => {
    const data = standardTemplate();
    const saved = await save.mutateAsync({
      id: newIdentity(),
      revision: 0,
      idempotencyKey: newIdentity(),
      payload: { kind: "template", data },
    });
    setSelected(saved.id);
    return { ...saved, data };
  };
  const create = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const template = templateId ? await loadTemplate(templateId) : await createStarter();
      const data = blankResume(
        template.data,
        template.id,
        template.revision,
        name.trim() || "Untitled résumé",
      );
      data.job = job ?? null;
      const saved = await save.mutateAsync({
        id: newIdentity(),
        revision: 0,
        idempotencyKey: newIdentity(),
        payload: { kind: "resume", data },
      });
      window.location.assign(`/resumes/${saved.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to create résumé.");
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.stopPropagation();
        event.preventDefault();
        if (!busy && templates.isSuccess) void create();
      }}
    >
      <label className="block text-sm">
        Résumé name
        <input
          className={`${inputClass} mt-2`}
          maxLength={240}
          placeholder="Untitled résumé"
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {templates.isPending && <p role="status">Loading templates…</p>}
      {templates.data &&
        (templates.data.length ? (
          <label className="block text-sm">
            Template
            <select
              className={`${inputClass} mt-2`}
              value={templateId}
              disabled={busy}
              onChange={(e) => setSelected(e.target.value)}
            >
              {templates.data.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="rounded bg-muted p-4 text-sm">
            River will add the Editorial starter to your templates and use it for this résumé.
          </p>
        ))}
      {(error || templates.error) && (
        <p role="alert" className="text-sm text-destructive">
          {error ?? templates.error?.message}
        </p>
      )}
      <DialogFooter>
        <Button variant="ghost" type="button" disabled={busy} onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !templates.isSuccess}>
          {busy ? "Creating…" : "Create résumé"}
        </Button>
      </DialogFooter>
    </form>
  );
}
