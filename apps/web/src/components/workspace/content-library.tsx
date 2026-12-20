import {
  type ContentItem,
  type ContentNode,
  cloneContent,
  contentItemSchema,
  newIdentity,
  valueSpans,
} from "@river/domain/workspace";
import { useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { ContentSummary, ContentTreeEditor, newField, newGroup } from "./content-tree-editor";
import { useRecordCommands, useRecords } from "./queries";
import { inputClass } from "./value-input";

function contentText(node: ContentNode): string {
  const value =
    node.kind === "field"
      ? valueSpans(node.value)
          .map((span) => span.text)
          .join("")
      : node.children.map(contentText).join(" ");
  return `${node.label} ${node.key} ${value}`;
}

type Draft = { id: string; revision: number; data: ContentItem };

export default function ContentLibrary() {
  const records = useRecords("content");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const index = useMemo(
    () =>
      records.data?.map((row) => ({
        row,
        text: `${row.data.name} ${contentText(row.data.content)}`.toLowerCase(),
      })) ?? [],
    [records.data],
  );
  const query = search.trim().toLowerCase();
  const rows = index.filter((item) => item.text.includes(query));
  return (
    <div className="space-y-7 p-5 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif font-normal text-4xl">Content library</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Reusable bullets, skills, entries, and sections. Each copy can evolve independently.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              setEditing({
                id: newIdentity(),
                revision: 0,
                data: { version: 1, name: "Untitled field", content: newField() },
              })
            }
          >
            New field
          </Button>
          <Button
            onClick={() =>
              setEditing({
                id: newIdentity(),
                revision: 0,
                data: { version: 1, name: "Untitled collection", content: newGroup() },
              })
            }
          >
            New collection
          </Button>
        </div>
      </header>
      {records.error && (
        <p role="alert" className="text-destructive">
          {records.error.message}
        </p>
      )}
      <input
        className={`${inputClass} w-full max-w-xl`}
        type="search"
        aria-label="Search content"
        placeholder="Search content…"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="max-w-4xl">
        <section className="divide-y">
          {records.isPending && <p role="status">Loading content…</p>}
          {records.isSuccess && !rows.length && (
            <div className="rounded border border-dashed p-8 text-sm text-muted-foreground">
              {index.length ? (
                <>
                  No matching content.{" "}
                  <Button variant="link" onClick={() => setSearch("")}>
                    Clear search
                  </Button>
                </>
              ) : (
                "Save a selection from your Fact Bank or create content here."
              )}
            </div>
          )}
          {rows.map(({ row }) => (
            <button
              type="button"
              key={row.id}
              className={`block w-full [overflow-wrap:anywhere] space-y-2 p-4 text-left hover:bg-muted/40 ${editing?.id === row.id ? "bg-primary/5 ring-1 ring-primary" : ""}`}
              onClick={() => {
                setEditing({ id: row.id, revision: row.revision, data: row.data });
              }}
            >
              <h2 className="font-medium">{row.data.name}</h2>
              <p className="line-clamp-3 text-sm text-muted-foreground">
                <ContentSummary node={row.data.content} />
              </p>
              <p className="text-xs text-muted-foreground">
                {row.data.content.kind === "field"
                  ? row.data.content.value.kind
                  : `${row.data.content.children.length} fields and groups`}
              </p>
            </button>
          ))}
        </section>
        {editing && <ContentEditor initial={editing} close={() => setEditing(null)} />}
      </div>
    </div>
  );
}

function ContentEditor({ initial, close }: { initial: Draft; close: () => void }) {
  const [editing, setEditing] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const commands = useRecordCommands();
  const busy = commands.save.isPending || commands.remove.isPending;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="max-h-[92dvh] overflow-y-auto p-4 sm:max-w-2xl sm:p-6"
      >
        <DialogTitle className="font-serif text-3xl font-normal">
          {editing.revision ? "Edit content" : "New content"}
        </DialogTitle>
        <DialogDescription>
          Field keys match content to template fields. Changes apply to this library copy.
        </DialogDescription>
        <form
          className="min-w-0 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || confirming) return;
            const result = contentItemSchema.safeParse(editing.data);
            if (!result.success) {
              setError(result.error.issues[0]?.message ?? "Check the fields in this collection.");
              return;
            }
            try {
              await commands.save.mutateAsync({
                id: editing.id,
                revision: editing.revision,
                idempotencyKey: newIdentity(),
                payload: { kind: "content", data: result.data },
              });
              close();
            } catch (error) {
              setError(error instanceof Error ? error.message : "Unable to save content.");
            }
          }}
        >
          <fieldset disabled={busy || confirming} className="min-w-0 space-y-4">
            <label className="block text-sm">
              Name
              <input
                className={`${inputClass} mt-2 w-full`}
                required
                maxLength={240}
                value={editing.data.name}
                onChange={(event) =>
                  setEditing({
                    ...editing,
                    data: { ...editing.data, name: event.target.value },
                  })
                }
              />
            </label>
            <ContentTreeEditor
              key={editing.id}
              node={editing.data.content}
              onChange={(content) => setEditing({ ...editing, data: { ...editing.data, content } })}
            />
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background py-3">
            {confirming ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  variant="destructive"
                  onClick={async () => {
                    try {
                      await commands.remove.mutateAsync({
                        id: editing.id,
                        revision: editing.revision,
                        kind: "content",
                      });
                      close();
                    } catch (error) {
                      setError(
                        error instanceof Error ? error.message : "Unable to remove content.",
                      );
                    }
                  }}
                >
                  Move to Trash
                </Button>
              </>
            ) : (
              <>
                <Button type="submit" disabled={commands.save.isPending}>
                  Save content
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={close}>
                  Cancel
                </Button>
                {editing.revision > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        setEditing({
                          id: newIdentity(),
                          revision: 0,
                          data: {
                            ...editing.data,
                            name: `${editing.data.name} copy`,
                            content: cloneContent(editing.data.content),
                          },
                        })
                      }
                    >
                      Duplicate
                    </Button>
                    <Button
                      type="button"
                      disabled={busy}
                      variant="ghost"
                      onClick={() => setConfirming(true)}
                    >
                      Delete
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
