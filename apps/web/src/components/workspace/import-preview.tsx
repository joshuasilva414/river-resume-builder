import {
  blankValue,
  type CandidateFact,
  type FactContext,
  factContextSchema,
  newIdentity,
  populated,
  valueSpans,
} from "@river/domain/workspace";
import { useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { FactEditor } from "./fact-editor";
import { SelectFacts } from "./select-facts";
import { inputClass } from "./value-input";

export function ImportPreview({
  facts,
  contexts,
  selected,
  setFacts,
  setContexts,
  setSelected,
  reset,
}: {
  facts: CandidateFact[];
  contexts: FactContext[];
  selected: Set<string>;
  setFacts: (facts: CandidateFact[]) => void;
  setContexts: (contexts: FactContext[]) => void;
  setSelected: (ids: string[]) => void;
  reset: () => void;
}) {
  const [editing, setEditing] = useState<CandidateFact | null>(null);
  const [query, setQuery] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const labels = new Map(contexts.map((context) => [context.id, context.label]));
  const rows = useMemo(
    () =>
      facts.map((fact) => ({
        fact,
        value: valueSpans(fact.value)
          .map((span) => span.text)
          .join(""),
        complete: populated(fact.value) && !!fact.label.trim(),
      })),
    [facts],
  );
  const search = query.trim().toLowerCase();
  const visible = rows.filter(
    ({ fact, value }) =>
      !search ||
      [fact.label, value, labels.get(fact.contextId ?? "")].some((part) =>
        part?.toLowerCase().includes(search),
      ),
  );
  const updateContext = (context: FactContext) =>
    setContexts(contexts.map((item) => (item.id === context.id ? context : item)));
  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="Editable import preview">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-serif font-normal text-2xl">Import preview</h2>
        <Button
          variant="outline"
          size="sm"
          disabled={contexts.length >= 100}
          onClick={() =>
            setContexts([...contexts, { id: newIdentity(), label: "New context", kind: "custom" }])
          }
        >
          Add context
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={facts.length >= 500}
          onClick={() =>
            setEditing({
              id: newIdentity(),
              key: "detail",
              label: "",
              contextId: contexts[0]?.id ?? null,
              sourceId: null,
              value: blankValue("text"),
            })
          }
        >
          Add a fact
        </Button>
      </div>
      {contexts.map((context) => (
        <div key={context.id} className="grid min-w-0 grid-cols-[1fr_auto] gap-2">
          <input
            aria-label="Context name"
            placeholder="Context name"
            maxLength={240}
            className={`${inputClass} min-w-0`}
            value={context.label}
            onChange={(e) => updateContext({ ...context, label: e.target.value })}
          />
          <select
            aria-label="Context type"
            className={inputClass}
            value={context.kind}
            onChange={(e) =>
              updateContext({
                ...context,
                kind: factContextSchema.shape.kind.parse(e.target.value),
              })
            }
          >
            {factContextSchema.shape.kind.options.map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </select>
        </div>
      ))}
      {!facts.length ? (
        <p className="rounded border border-dashed p-8 text-sm text-muted-foreground">
          Paste a list or choose a document to preview facts. You can also add a fact manually.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${inputClass} min-w-36 flex-1`}
              aria-label="Search preview"
              type="search"
              placeholder="Search preview…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <SelectFacts
              visible={visible.map((row) => row.fact.id)}
              selected={selected}
              onChange={setSelected}
              limit={500}
            />
          </div>
          {contexts.length > 0 && (
            <select
              aria-label="Group selected facts"
              className={inputClass}
              disabled={!selected.size}
              value=""
              onChange={(e) => {
                const id = e.target.value;
                setFacts(
                  facts.map((fact) =>
                    selected.has(fact.id)
                      ? { ...fact, contextId: id === "ungrouped" ? null : id }
                      : fact,
                  ),
                );
              }}
            >
              <option disabled value="">
                Assign {selected.size} selected to a context…
              </option>
              <option value="ungrouped">Ungrouped</option>
              {contexts.map((context) => (
                <option key={context.id} value={context.id}>
                  {context.label}
                </option>
              ))}
            </select>
          )}
          {!visible.length && <p role="status">No matching facts.</p>}
          <div className="max-h-[50dvh] divide-y overflow-y-auto rounded border">
            {visible.map(({ fact, value, complete }) => (
              <div
                key={fact.id}
                className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50 [content-visibility:auto] [contain-intrinsic-size:auto_66px]"
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  aria-label={`Include ${value || fact.label}`}
                  checked={selected.has(fact.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, fact.id]
                        : [...selected].filter((id) => id !== fact.id),
                    )
                  }
                />
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left text-sm"
                  onClick={() => setEditing(fact)}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block text-xs text-muted-foreground">
                      {fact.label} {fact.contextId && `· ${labels.get(fact.contextId)}`}
                    </span>
                    {value}
                    {!complete && (
                      <span className="block text-destructive">Needs a label and value</span>
                    )}
                  </span>
                  <span className="text-xs text-primary">Edit</span>
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {confirmReset ? (
              <>
                <span className="text-sm">Discard all preview edits?</span>
                <Button variant="outline" size="sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    reset();
                    setQuery("");
                    setConfirmReset(false);
                  }}
                >
                  Discard preview
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
                Clear preview
              </Button>
            )}
          </div>
        </>
      )}
      {editing && (
        <FactEditor
          initial={{ fact: editing, revision: 0 }}
          contexts={contexts}
          close={() => setEditing(null)}
          preview={(fact) => {
            if (facts.some((item) => item.id === fact.id))
              setFacts(facts.map((item) => (item.id === fact.id ? fact : item)));
            else {
              setFacts([...facts, fact]);
              setSelected([...selected, fact.id]);
              setQuery("");
            }
          }}
        />
      )}
    </section>
  );
}
