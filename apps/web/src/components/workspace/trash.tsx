import { newIdentity } from "@river/domain/workspace";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { getWorkspaceTrash, restoreWorkspaceRecord } from "~/server/workspace";
import { inputClass } from "./value-input";

export default function Trash() {
  const client = useQueryClient(),
    [error, setError] = useState<string | null>(null),
    [pending, setPending] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const records = useQuery({
    queryKey: ["workspace-trash"],
    queryFn: async () => {
      const result = await getWorkspaceTrash();
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const search = query.trim().toLowerCase();
  const matches = records.data?.filter((row) =>
    `${row.name} ${row.kind}`.toLowerCase().includes(search),
  );
  return (
    <div className="space-y-6 p-5 lg:p-10">
      <h1 className="font-serif text-4xl">Trash</h1>
      <p>
        Restore facts, contexts, content, templates, and résumés. Earlier material is in{" "}
        <a href="/archive" className="text-primary">
          Previous workspace
        </a>
        .
      </p>
      {(error || records.error) && (
        <p role="alert" className="text-destructive">
          {error ?? records.error?.message}
        </p>
      )}
      {records.isPending && <p role="status">Loading deleted items…</p>}
      {!!records.data?.length && (
        <input
          type="search"
          aria-label="Search trash"
          className={inputClass}
          placeholder="Search by name or type…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {!!records.data?.length && !matches?.length && (
        <p role="status">No deleted items match your search.</p>
      )}
      {records.data?.length === 0 && (
        <p className="border border-dashed p-10 text-center">Trash is empty.</p>
      )}
      {matches?.map((record) => (
        <article key={record.id} className="flex items-center justify-between gap-4 border-b py-4">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h2 className="font-serif text-2xl">{record.name}</h2>
            <p className="text-sm text-muted-foreground">
              {record.kind} · deleted{" "}
              {record.deletedAt && new Date(record.deletedAt).toLocaleDateString()}
            </p>
          </div>
          <Button
            variant="outline"
            disabled={!!pending}
            onClick={async () => {
              setPending(record.id);
              setError(null);
              try {
                const result = await restoreWorkspaceRecord({
                  data: { id: record.id, revision: record.revision, idempotencyKey: newIdentity() },
                });
                if (!result.ok) throw Error(result.error.title);
                await Promise.all([
                  records.refetch(),
                  client.invalidateQueries({ queryKey: ["workspace", record.kind] }),
                ]);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Restore failed.");
              } finally {
                setPending(null);
              }
            }}
          >
            {pending === record.id ? "Restoring…" : "Restore"}
          </Button>
        </article>
      ))}
    </div>
  );
}
