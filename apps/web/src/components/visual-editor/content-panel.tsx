import { type ContentNode, cloneContent } from "@river/domain/workspace";
import { ArrowUpRight, FileCheck, Layers, Plus } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { useRecords } from "~/components/workspace/queries";
import { contentText } from "./content-labels";
import { DraftReview } from "./draft-review";
import { openDialog } from "./editor-keys";
import { FactChoices, SourceSearch } from "./fact-choices";
import { InsertReview, type ReviewSource } from "./insert-review";
import { SelectionControls } from "./selection-controls";
import { SuggestionPanel } from "./suggestion-panel";
import type { EditorController } from "./use-editor-controller";

type SourceTab = "content" | "facts" | "unused";

const ContentList = memo(function ContentList({
  items,
  query,
  unused,
  prepare,
}: {
  items: { id: string; name: string; node: ContentNode }[];
  query: string;
  unused: boolean;
  prepare: (source: ReviewSource) => void;
}) {
  const [limit, setLimit] = useState(25);
  const index = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        preview: contentText(item.node),
      })),
    [items],
  );
  const filtered = useMemo(
    () =>
      query
        ? index.filter(({ name, preview }) => `${name} ${preview}`.toLowerCase().includes(query))
        : index,
    [index, query],
  );
  if (!items.length)
    return (
      <div className="space-y-2 px-2 py-3 text-[13px] leading-5 text-muted-foreground">
        <p>
          Your library is empty. Select a block on the page and choose Save a copy to reuse it here.
        </p>
        <a
          href="/content"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          Open content library <ArrowUpRight className="size-3.5" />
        </a>
      </div>
    );
  if (!filtered.length)
    return (
      <p role="status" className="p-2 text-[13px] text-muted-foreground">
        No matches. Try another search.
      </p>
    );
  return (
    <>
      {unused && (
        <p className="px-2 pb-2 text-xs leading-5 text-muted-foreground">
          These values stay with this résumé and don’t appear in the PDF.
        </p>
      )}
      <ul className="divide-y divide-border/70">
        {filtered.slice(0, limit).map(({ id, name, node, preview }) => (
          <li key={id} className="py-1">
            <button
              type="button"
              className="group block w-full space-y-1.5 rounded-md px-2 py-2.5 text-left hover:bg-muted"
              aria-label={`Preview ${name}`}
              aria-haspopup="dialog"
              onClick={openDialog(() =>
                prepare({
                  name,
                  node: unused ? node : cloneContent(node),
                  unusedId: unused ? node.id : undefined,
                }),
              )}
            >
              <span className="flex items-start justify-between gap-3">
                <span className="line-clamp-2 text-[13px] font-semibold leading-5 [overflow-wrap:anywhere]">
                  {name}
                </span>
                <Plus className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
              </span>
              <span className="line-clamp-2 text-xs leading-[1.55] text-muted-foreground [overflow-wrap:anywhere]">
                {preview || "Empty block"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {filtered.length > limit && (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => setLimit(limit + 25)}>
          Show more ({filtered.length - limit})
        </Button>
      )}
    </>
  );
});

export function ContentPanel({ id, controller: c }: { id: string; controller: EditorController }) {
  const [source, setSource] = useState<SourceTab>("content");
  const [review, setReview] = useState<ReviewSource | null>(null);
  const [selectedFacts, setSelectedFacts] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const unused = c.resume.unused;
  const tab = source === "unused" && !unused.length ? "content" : source;
  const library = useRecords("content", tab === "content");
  const items = useMemo(
    () =>
      tab === "unused"
        ? unused.map((node) => ({ id: node.id, name: node.label || node.key, node }))
        : (library.data ?? []).map((row) => ({
            id: row.id,
            name: row.data.name,
            node: row.data.content,
          })),
    [library.data, unused, tab],
  );
  const query = search.trim().toLowerCase();
  const switchTab = (next: SourceTab) => {
    setSource(next);
    setSearch("");
  };
  if (c.suggestionTarget)
    return <SuggestionPanel key={c.suggestionTarget} id={id} controller={c} />;
  return (
    <aside className="visual-inspector editor-content" aria-label="Résumé content controls">
      {c.content ? (
        <SelectionControls controller={c} notify={c.notify} />
      ) : (
        <section className="space-y-1 px-5 pt-6">
          <h2 className="text-[22px] font-medium">Saved content</h2>
          <p className="text-[13px] leading-5 text-muted-foreground">
            Preview an item to choose where it goes.
          </p>
          <DraftReview controller={c} />
        </section>
      )}
      <div className="space-y-3 px-5 pt-4 pb-2">
        <div className="editor-sources">
          <button
            type="button"
            aria-pressed={tab === "content"}
            onClick={() => switchTab("content")}
          >
            {!unused.length && <Layers />} Library
          </button>
          <button type="button" aria-pressed={tab === "facts"} onClick={() => switchTab("facts")}>
            {!unused.length && <FileCheck />} Facts
            {selectedFacts.length > 0 && ` (${selectedFacts.length})`}
          </button>
          {unused.length > 0 && (
            <button
              type="button"
              aria-pressed={tab === "unused"}
              onClick={() => switchTab("unused")}
            >
              Unused ({unused.length})
            </button>
          )}
        </div>
        <SourceSearch
          label="Search insertable content"
          placeholder={
            tab === "content"
              ? "Search library"
              : tab === "unused"
                ? "Search unused content"
                : "Search facts or context"
          }
          value={search}
          onChange={setSearch}
        />
      </div>
      {tab === "facts" ? (
        <FactChoices
          job={c.resume.job}
          sections={c.resume.sections}
          query={query}
          selectedFacts={selectedFacts}
          setSelectedFacts={setSelectedFacts}
          prepare={setReview}
        />
      ) : (
        <div className="editor-source-list" key={tab}>
          {tab === "content" && library.isPending ? (
            <p role="status" className="p-2 text-xs">
              Loading library…
            </p>
          ) : tab === "content" && library.error ? (
            <p role="alert" className="p-2 text-xs text-destructive">
              {library.error.message}
            </p>
          ) : (
            <ContentList
              items={items}
              query={query}
              unused={tab === "unused"}
              prepare={setReview}
            />
          )}
        </div>
      )}
      {review && (
        <InsertReview
          controller={c}
          source={review}
          onClose={() => setReview(null)}
          onInsert={() => {
            setReview(null);
            if (tab === "facts") setSelectedFacts([]);
          }}
        />
      )}
    </aside>
  );
}
