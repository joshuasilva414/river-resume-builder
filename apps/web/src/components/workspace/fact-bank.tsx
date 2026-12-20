import {
  blankValue,
  contentFromFacts,
  type FactContext,
  factContextSchema,
  newIdentity,
  valueKindSchema,
} from "@river/domain/workspace";
import { MoreHorizontal, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { type FactDraft, FactEditor } from "./fact-editor";
import { useFactIndex, useRecordCommands, useRecords } from "./queries";
import { SelectFacts } from "./select-facts";
import { inputClass, ValueText } from "./value-input";

export default function FactBank() {
  const { facts, index } = useFactIndex();
  const contexts = useRecords("context"),
    commands = useRecordCommands();
  const [query, setQuery] = useState(""),
    [kind, setKind] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [editing, setEditing] = useState<FactDraft | null>(null),
    [context, setContext] = useState<{ data: FactContext; revision: number } | null>(null),
    [failure, setFailure] = useState<string | null>(null);
  const factRows = facts.data ?? [];
  const contextRows = contexts.data ?? [];
  const labels = useMemo(
    () => new Map(contexts.data?.map((row) => [row.id, row.data.label.toLowerCase()])),
    [contexts.data],
  );
  const search = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const rows = new Map<string | null, typeof factRows>();
    for (const { row, text } of index) {
      if (kind && row.data.value.kind !== kind) continue;
      const id = row.data.contextId;
      if (!text.includes(search) && !(id && labels.get(id)?.includes(search))) continue;
      const group = rows.get(id);
      if (group) group.push(row);
      else rows.set(id, [row]);
    }
    return rows;
  }, [index, kind, search, labels]);
  const selectedIds = new Set(selected);
  const [savedContent, setSavedContent] = useState(false);
  const newFact = () => {
    const id = newIdentity();
    setEditing({
      revision: 0,
      fact: {
        id,
        key: "detail",
        label: "",
        value: blankValue("text"),
        contextId: null,
        sourceId: null,
      },
    });
  };
  return (
    <div className="flex flex-col gap-7 p-5 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif font-normal text-4xl">Fact Bank</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The details of your experience, ready to use.
          </p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" asChild>
            <a href="/facts/import">Import facts</a>
          </Button>
          <Button onClick={newFact}>
            <Plus />
            New fact
          </Button>
        </div>
      </header>
      {(failure || facts.error || contexts.error) && (
        <p role="alert" className="text-destructive">
          {failure ?? facts.error?.message ?? contexts.error?.message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={`${inputClass} min-w-48 flex-1 !w-auto`}
          type="search"
          aria-label="Search facts"
          placeholder="Search facts, employers, projects…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Filter fact type"
          className={`${inputClass} !w-40`}
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">All types</option>
          {valueKindSchema.options.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
        <SelectFacts
          visible={Array.from(groups.values()).flatMap((rows) => rows.map((row) => row.id))}
          selected={selectedIds}
          onChange={setSelected}
          limit={1000}
        />
        <Button
          variant="ghost"
          onClick={() =>
            setContext({ revision: 0, data: { id: newIdentity(), label: "", kind: "custom" } })
          }
        >
          + New context
        </Button>
      </div>
      {savedContent && (
        <p role="status" className="text-sm">
          Saved to your{" "}
          <a href="/content" className="text-primary underline">
            content library
          </a>
          .
        </p>
      )}
      {context && (
        <form
          className="flex flex-wrap items-end gap-3 border p-4"
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              await commands.save.mutateAsync({
                id: context.data.id,
                revision: context.revision,
                idempotencyKey: newIdentity(),
                payload: { kind: "context", data: context.data },
              });
              setContext(null);
            } catch (error) {
              setFailure(error instanceof Error ? error.message : "Unable to save context.");
            }
          }}
        >
          <label className="flex-1">
            Context name
            <input
              required
              className={inputClass}
              value={context.data.label}
              onChange={(event) =>
                setContext({ ...context, data: { ...context.data, label: event.target.value } })
              }
            />
          </label>
          <label>
            Type
            <select
              className={inputClass}
              value={context.data.kind}
              onChange={(event) => {
                setContext({
                  ...context,
                  data: {
                    ...context.data,
                    kind: factContextSchema.shape.kind.parse(event.target.value),
                  },
                });
              }}
            >
              {factContextSchema.shape.kind.options.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={commands.save.isPending}>
            Save context
          </Button>
          <Button type="button" variant="ghost" onClick={() => setContext(null)}>
            Cancel
          </Button>
          {context.revision > 0 && (
            <Button
              type="button"
              variant="ghost"
              onClick={async () => {
                try {
                  await commands.remove.mutateAsync({
                    id: context.data.id,
                    revision: context.revision,
                    kind: "context",
                  });
                  setContext(null);
                  setFailure(null);
                } catch (error) {
                  setFailure(error instanceof Error ? error.message : "Unable to delete context.");
                }
              }}
            >
              Delete context
            </Button>
          )}
        </form>
      )}
      <div className="flex flex-col gap-8 xl:flex-row">
        <div className="min-w-0 flex-1">
          {(facts.isPending || contexts.isPending) && <p role="status">Loading facts…</p>}
          {facts.isSuccess && factRows.length === 0 && (
            <div className="py-16">
              <h2 className="font-serif font-normal text-3xl">Start with what you know.</h2>
              <p className="mt-3 max-w-lg text-muted-foreground">
                Add a role, a project, a skill, or an accomplishment. Import a document to collect
                several facts at once.
              </p>
              <Button className="mt-6" onClick={newFact}>
                Add your first fact
              </Button>
            </div>
          )}
          {factRows.length > 0 && groups.size === 0 && (
            <div className="space-y-4 py-10 text-center">
              <p role="status" className="font-serif text-2xl">
                No matching facts
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setKind("");
                  setQuery("");
                }}
              >
                Clear filters
              </Button>
            </div>
          )}
          {[
            ...contextRows.map((row) => ({ id: row.id, label: row.data.label, row })),
            { id: null, label: "Ungrouped", row: null },
          ].map((group) => {
            const rows = groups.get(group.id) ?? [];
            if (!rows.length && !group.row) return null;
            if (!rows.length && (search || kind)) return null;
            return (
              <section
                key={group.id ?? "ungrouped"}
                className="mb-6 [content-visibility:auto] [contain-intrinsic-size:auto_500px]"
              >
                <div className="flex items-center justify-between border-b py-4">
                  <h2 className="font-serif font-normal text-2xl">{group.label}</h2>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      {rows.length} {rows.length === 1 ? "fact" : "facts"}
                    </span>
                    {group.row && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${group.label}`}
                        onClick={() =>
                          setContext({ data: group.row.data, revision: group.row.revision })
                        }
                      >
                        <MoreHorizontal />
                      </Button>
                    )}
                  </div>
                </div>
                {rows.map((row) => (
                  <div
                    key={row.id}
                    className={`flex items-center gap-3 border-b px-2 py-3 hover:bg-muted/50 ${selectedIds.has(row.id) ? "bg-accent" : ""}`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.data.label}`}
                      checked={selectedIds.has(row.id)}
                      disabled={selectedIds.size >= 1000 && !selectedIds.has(row.id)}
                      onChange={(event) =>
                        setSelected((ids) =>
                          event.target.checked
                            ? [...ids, row.id]
                            : ids.filter((id) => id !== row.id),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 flex-col gap-1.5 text-left"
                      onClick={() => setEditing({ fact: row.data, revision: row.revision })}
                    >
                      <span className="text-xs text-muted-foreground">{row.data.label}</span>
                      <span className="text-[15px] leading-5.5 [overflow-wrap:anywhere]">
                        <ValueText value={row.data.value} />
                      </span>
                    </button>
                    <span className="w-12 text-xs text-muted-foreground">
                      {row.data.value.kind}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Edit ${row.data.label}`}
                      onClick={() => setEditing({ fact: row.data, revision: row.revision })}
                    >
                      <MoreHorizontal />
                    </Button>
                  </div>
                ))}
              </section>
            );
          })}
          {selected.length > 0 && (
            <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t bg-background py-4">
              <span className="text-sm">{selected.length} selected</span>
              <Button variant="ghost" size="sm" className="mr-auto" onClick={() => setSelected([])}>
                Clear selection
              </Button>
              <Button
                variant="outline"
                disabled={commands.save.isPending}
                onClick={async () => {
                  try {
                    const chosen = factRows
                      .filter((row) => selectedIds.has(row.id))
                      .map((row) => row.data);
                    const name =
                      chosen.length === 1 ? (chosen[0]?.label ?? "Saved content") : "Saved facts";
                    const group = contentFromFacts(chosen, name);
                    await commands.save.mutateAsync({
                      id: newIdentity(),
                      revision: 0,
                      idempotencyKey: newIdentity(),
                      payload: {
                        kind: "content",
                        data: {
                          version: 1,
                          name,
                          content: chosen.length === 1 ? (group.children[0] ?? group) : group,
                        },
                      },
                    });
                    setSelected([]);
                    setSavedContent(true);
                    setFailure(null);
                  } catch (error) {
                    setFailure(error instanceof Error ? error.message : "Unable to save content.");
                  }
                }}
              >
                Save as reusable content
              </Button>
            </div>
          )}
        </div>
        {editing && (
          <FactEditor
            initial={editing}
            contexts={contextRows.map((row) => row.data)}
            close={() => setEditing(null)}
            removed={(id) => setSelected((ids) => ids.filter((other) => other !== id))}
          />
        )}
      </div>
    </div>
  );
}
