import {
  emptyDefinition,
  newIdentity,
  standardTemplate,
  type VisualTemplate,
} from "@river/domain/workspace";
import { ArrowUpRight, FileText, PanelsTopLeft, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { CreateResume } from "~/components/workspace/create-resume";
import { useDocuments, useRecordCommands } from "~/components/workspace/queries";
import { inputClass } from "~/components/workspace/value-input";
export default function DocumentList({ kind }: { kind: "template" | "resume" }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [removing, setRemoving] = useState<string>();
  const [removed, setRemoved] = useState<string>();
  const records = useDocuments(kind),
    commands = useRecordCommands(),
    [error, setError] = useState<string | null>(null);
  const query = search.trim().toLowerCase();
  const rows = records.data?.filter((record) => record.name.toLowerCase().includes(query)) ?? [];
  if (sort === "name")
    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const Icon = kind === "template" ? PanelsTopLeft : FileText;
  const plural = kind === "template" ? "templates" : "résumés";
  const date = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const create = async (blank = false) => {
    const id = newIdentity();
    let data = standardTemplate();
    if (blank) {
      const definition = emptyDefinition("Custom section");
      data = {
        version: 1,
        name: "Untitled template",
        page: { size: "LETTER", margin: 36 },
        style: { fontFamily: "sans", fontSize: 10, gap: 12 },
        definitions: [definition],
        sections: [
          {
            id: newIdentity(),
            key: "custom",
            label: "Custom section",
            definitionId: definition.id,
          },
        ],
      } satisfies VisualTemplate;
    }
    try {
      await commands.save.mutateAsync({
        id,
        revision: 0,
        idempotencyKey: newIdentity(),
        payload: { kind: "template", data },
      });
      window.location.assign(`/templates/${id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to create template.");
    }
  };
  return (
    <div className="space-y-8 p-5 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl font-normal">
            {kind === "template" ? "Visual templates" : "Résumés"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {kind === "template"
              ? "Define reusable layouts, fields, labels, and repeating entries."
              : "Tailor content while your template takes care of the layout."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {kind === "template" ? (
            <>
              <Button
                variant="outline"
                disabled={commands.save.isPending}
                onClick={() => void create(true)}
              >
                Start blank
              </Button>
              <Button disabled={commands.save.isPending} onClick={() => void create()}>
                Use editorial starter
              </Button>
            </>
          ) : (
            <CreateResume />
          )}
        </div>
      </header>
      {(error || records.error) && (
        <p role="alert" className="text-destructive">
          {error ?? records.error?.message}
        </p>
      )}
      {records.data?.length === 0 && (
        <div className="rounded border border-dashed p-10 text-center">
          <h2 className="font-serif text-2xl font-normal">
            {kind === "template" ? "Your first layout starts here." : "Build your first résumé."}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {kind === "template"
              ? "Choose a starter or compose your own custom structure."
              : "Choose New résumé to start with an existing layout or the Editorial starter."}
          </p>
        </div>
      )}
      {records.isPending && <p role="status">Loading {plural}…</p>}
      {removed && (
        <p role="status" className="break-words text-sm">
          Moved “{removed}” to{" "}
          <a href="/trash" className="text-primary underline">
            Trash
          </a>
          . You can restore it there.
        </p>
      )}
      {!!records.data?.length && (
        <section aria-label={kind === "template" ? "Saved templates" : "Saved résumés"}>
          <div className="flex flex-wrap items-center gap-3 pb-5">
            <div className="relative min-w-40 flex-1 sm:max-w-sm">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-3 size-4 text-muted-foreground"
              />
              <input
                type="search"
                aria-label={`Search ${plural}`}
                className={`${inputClass} pl-9`}
                placeholder={`Search ${plural} by name`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <span role="status" className="text-sm text-muted-foreground">
              {rows.length} of {records.data.length}
            </span>
            <select
              aria-label={`Sort ${plural}`}
              className={`${inputClass} ml-auto sm:w-auto`}
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="recent">Recently edited</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
          {!rows.length && (
            <div className="space-y-3 border-t py-12 text-center">
              <h2 className="font-serif text-2xl">No matching {plural}</h2>
              <Button variant="outline" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </div>
          )}
          <div className="divide-y border-y">
            {rows.map((record) => (
              <article
                key={record.id}
                className="group flex flex-wrap items-center gap-x-3 hover:bg-muted/40"
              >
                <a
                  className="flex min-w-0 flex-1 items-center gap-4 py-5 pl-1 sm:pl-3"
                  href={`/${kind === "template" ? "templates" : "resumes"}/${record.id}`}
                >
                  <Icon
                    aria-hidden="true"
                    className="hidden size-5 shrink-0 text-primary sm:block"
                  />
                  <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                    <h2 className="flex items-center gap-2 break-words font-serif text-[22px] font-normal leading-tight [overflow-wrap:anywhere] group-hover:text-primary">
                      {record.name}
                      <ArrowUpRight
                        aria-hidden="true"
                        className="hidden size-4 shrink-0 opacity-0 group-hover:opacity-100 sm:block"
                      />
                    </h2>
                    <p className="mt-1 shrink-0 text-xs text-muted-foreground sm:mt-0">
                      Edited {date.format(record.updatedAt)} · Revision {record.revision}
                    </p>
                  </div>
                </a>
                {removing === record.id ? (
                  <div className="flex w-full items-center justify-end gap-2 pb-3 md:w-auto md:pb-0">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={commands.remove.isPending}
                      onClick={() => setRemoving(undefined)}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={commands.remove.isPending}
                      onClick={async () => {
                        setError(null);
                        try {
                          await commands.remove.mutateAsync({
                            id: record.id,
                            revision: record.revision,
                            kind,
                          });
                          setRemoved(record.name);
                          setRemoving(undefined);
                        } catch (error) {
                          setError(
                            error instanceof Error
                              ? error.message
                              : "Unable to move document to Trash.",
                          );
                        }
                      }}
                    >
                      Move to Trash
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${record.name}`}
                    className="text-muted-foreground hover:text-destructive"
                    disabled={commands.remove.isPending}
                    onClick={() => {
                      setRemoving(record.id);
                      setRemoved(undefined);
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
