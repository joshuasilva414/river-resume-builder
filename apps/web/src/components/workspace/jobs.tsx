import { type JobTargetInput, newIdentity } from "@river/domain/workspace";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { getWorkspaceJob } from "~/server/workspace-analysis-functions";
import { listJobTargets, saveWorkspaceJob } from "~/server/workspace-jobs";
import { CreateResume } from "./create-resume";
import { JobFacts } from "./job-facts";
import { JobImport } from "./job-import";
import { inputClass } from "./value-input";

export default function JobTargets({ id }: { id?: string }) {
  const [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false);
  const list = useQuery({
    enabled: !id,
    queryKey: ["workspace-jobs", query, archived],
    queryFn: async () => {
      const result = await listJobTargets({ data: { query, archived } });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const detail = useQuery({
    queryKey: ["workspace-job", id],
    enabled: !!id,
    queryFn: async () => {
      if (!id) throw Error("Select a job target.");
      const result = await getWorkspaceJob({ data: id });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const [adding, setAdding] = useState(false);
  const initial = detail.data;
  if (id)
    return (
      <div className="p-5 lg:p-10">
        <a href="/jobs" className="text-sm text-primary">
          ← Job targets
        </a>
        {detail.isPending && <p role="status">Loading job…</p>}
        {detail.error && <p role="alert">{detail.error.message}</p>}
        {initial && (
          <JobForm
            saved
            key={`${initial.id}:${initial.revision}`}
            initial={{
              id: initial.id,
              revision: initial.revision,
              idempotencyKey: newIdentity(),
              details: { ...initial.details },
              description: initial.description,
              url: initial.url,
              factIds: initial.factIds,
              archived: !!initial.archivedAt,
            }}
            onSaved={() => detail.refetch()}
            history={initial.snapshots}
          />
        )}
      </div>
    );
  return (
    <div className="space-y-7 p-5 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl font-normal">Job targets</h1>
          <p className="mt-2 text-muted-foreground">
            Import a posting from a URL or enter the details yourself.
          </p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)}>Add job target</Button>}
      </header>
      {adding && (
        <JobForm
          initial={{
            id: newIdentity(),
            revision: 0,
            idempotencyKey: newIdentity(),
            details: { role: "", company: "", location: "" },
            description: "",
            url: null,
            factIds: [],
            archived: false,
          }}
          onCancel={() => setAdding(false)}
          onSaved={async (id) => window.location.assign(`/jobs/${id}`)}
        />
      )}
      {!adding && (
        <>
          <div className="flex flex-wrap gap-3">
            <input
              className={`${inputClass} min-w-40 flex-1`}
              maxLength={200}
              type="search"
              aria-label="Search job targets"
              placeholder="Search roles or companies"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button
              variant="outline"
              aria-pressed={archived}
              onClick={() => setArchived(!archived)}
            >
              {archived ? "Show active" : "Show archived"}
            </Button>
          </div>
          {list.error && <p role="alert">{list.error.message}</p>}
          {list.isPending && <p role="status">Loading jobs…</p>}
          {list.data?.length === 0 && (
            <p className="rounded border border-dashed p-10 text-center">
              {query
                ? "No matching jobs. Try another role or company."
                : archived
                  ? "No archived jobs."
                  : "Add a posting to start your first application."}
            </p>
          )}
          {list.data?.map((job) => (
            <a key={job.id} href={`/jobs/${job.id}`} className="block border-b py-5">
              <h2 className="font-serif text-2xl">{job.details.role}</h2>
              <p className="text-sm text-muted-foreground">
                {[job.details.company, job.details.location].filter(Boolean).join(" · ")}
              </p>
            </a>
          ))}
        </>
      )}
    </div>
  );
}
function JobForm({
  initial,
  onSaved,
  onCancel,
  saved = false,
  history = [],
}: {
  initial: JobTargetInput;
  onSaved: (id: string) => Promise<unknown>;
  onCancel?: () => void;
  saved?: boolean;
  history?: { id: string; text: string; createdAt: number }[];
}) {
  const [original] = useState(initial);
  const [draft, setDraft] = useState(initial),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const change = (next: Partial<JobTargetInput>) => {
    const idempotencyKey = newIdentity();
    setDraft((current) => ({ ...current, ...next, idempotencyKey }));
  };
  const dirty = draft !== original;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await saveWorkspaceJob({ data: draft });
      if (!result.ok) throw Error(result.error.title);
      await onSaved(result.value.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="mt-6 space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !importing && (!saved || dirty)) void save();
      }}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-3xl font-normal [overflow-wrap:anywhere]">
          {saved ? initial.details.role : "New job target"}
        </h2>
        {saved && (
          <CreateResume
            disabled={busy || importing || dirty || initial.description.length > 40000}
            job={{
              id: initial.id,
              title: [initial.details.company, initial.details.role].join(" · ").slice(0, 240),
              description: initial.description,
            }}
          />
        )}
      </header>
      {saved && initial.description.length > 40000 && (
        <p role="status">Shorten the description to 40,000 characters to use it in a résumé.</p>
      )}
      {saved && dirty && (
        <p role="status" className="text-sm text-muted-foreground">
          Save your changes before creating a résumé.
        </p>
      )}
      <fieldset disabled={busy || importing} className="grid min-w-0 gap-8 xl:grid-cols-2">
        <section className="min-w-0 space-y-4">
          <JobImport
            url={draft.url ?? ""}
            hasDetails={!!draft.description || Object.values(draft.details).some(Boolean)}
            importing={importing}
            setImporting={setImporting}
            onUrlChange={(url) => change({ url })}
            onImport={(posting) => {
              change(posting);
              setError(null);
            }}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            {(["role", "company", "location"] as const).map((key) => (
              <label
                key={key}
                className={
                  key === "role"
                    ? "block text-sm capitalize sm:col-span-2"
                    : "block text-sm capitalize"
                }
              >
                {key}
                <input
                  className={`${inputClass} mt-1`}
                  required={key !== "location"}
                  maxLength={200}
                  value={draft.details[key]}
                  onChange={(e) => change({ details: { ...draft.details, [key]: e.target.value } })}
                />
              </label>
            ))}
          </div>
          <label className="block text-sm">
            Job description
            <textarea
              className={`${inputClass} mt-1 min-h-64`}
              required
              maxLength={200000}
              value={draft.description}
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.archived}
              onChange={(e) => change({ archived: e.target.checked })}
            />
            Archived
          </label>
        </section>
        <JobFacts
          jobId={draft.id}
          description={draft.description}
          role={draft.details.role}
          canRefine={
            saved &&
            draft.description === initial.description &&
            draft.details.role === initial.details.role
          }
          selected={draft.factIds}
          onChange={(factIds) => change({ factIds })}
        />
      </fieldset>
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t bg-background py-4">
        {error && (
          <p role="alert" className="w-full text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy || importing || (saved && !dirty)}>
          {busy ? "Saving…" : saved && !dirty ? "Saved" : "Save job and selection"}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <span className="ml-auto text-sm text-muted-foreground" role="status">
          {draft.factIds.length} selected
        </span>
      </div>
      {!!history.length && (
        <details className="border-t pt-5">
          <summary>Saved job descriptions ({history.length})</summary>
          {history.map((snapshot) => (
            <details key={snapshot.id} className="py-3">
              <summary>{new Date(snapshot.createdAt).toLocaleString()}</summary>
              <p className="whitespace-pre-wrap text-sm">{snapshot.text}</p>
            </details>
          ))}
        </details>
      )}
    </form>
  );
}
