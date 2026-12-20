import { createJobFactRanker, factsForInsertion, type Resume } from "@river/domain/workspace";
import { ArrowRight, ArrowUpRight, Check, Search, X } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { useFactIndex, useJobPicks, useRecords } from "~/components/workspace/queries";
import { openDialog } from "./editor-keys";
import type { ReviewSource } from "./insert-review";

const pageSize = 25;

export function SourceSearch({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
      <input
        type="search"
        aria-label={label}
        className="h-9 w-full rounded-md border bg-background pr-3 pl-9 text-[13px] outline-none focus:border-primary focus:ring-1 focus:ring-primary"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export const FactChoices = memo(function FactChoices({
  job,
  sections,
  query,
  selectedFacts,
  setSelectedFacts,
  prepare,
  maxSelected,
}: {
  job: Resume["job"];
  sections: Resume["sections"];
  query: string;
  selectedFacts: string[];
  setSelectedFacts: (ids: string[]) => void;
  prepare?: (source: ReviewSource) => void;
  maxSelected?: number;
}) {
  const { facts, index } = useFactIndex();
  const contexts = useRecords("context");
  const [filterJob, setFilterJob] = useState<string>();
  const [hideUsed, setHideUsed] = useState(false);
  const [selectedOnly, setSelectedOnly] = useState(false);
  if (!selectedFacts.length && selectedOnly) setSelectedOnly(false);
  const [limit, setLimit] = useState(pageSize);
  const selectedIds = useMemo(() => new Set(selectedFacts), [selectedFacts]);
  const atLimit = maxSelected !== undefined && selectedIds.size >= maxSelected;
  const jobId = job?.id;
  const jobSelection = useJobPicks(jobId);
  const used = useMemo(() => {
    const used = new Set<string>();
    function collect(nodes: Resume["sections"]) {
      for (const node of nodes) {
        if (node.kind === "field") for (const id of node.factIds) used.add(id);
        else collect(node.children);
      }
    }
    collect(sections);
    return used;
  }, [sections]);
  // A context or job-pick refresh only changes labels and priority, not relevance.
  const matches = useMemo(() => {
    const matches = new Map<string, { order: number; reason?: string }>();
    if (job && index.length) {
      const rank = createJobFactRanker(index.map(({ row }) => row.data));
      rank({ role: job.title.split(" · ")[0] ?? "", description: job.description }).forEach(
        ({ fact, duplicates, reasons }, order) => {
          matches.set(fact.id, { order, reason: reasons[0] });
          for (const item of duplicates)
            matches.set(item.id, { order: order + index.length, reason: reasons[0] });
        },
      );
    }
    return matches;
  }, [index, job]);
  const ranked = useMemo(() => {
    const labels = new Map(contexts.data?.map((row) => [row.id, row.data.label]));
    const included = new Set(jobSelection.data);
    return index
      .map(({ row, value, text }) => {
        const context = labels.get(row.data.contextId ?? "") ?? "";
        return {
          row,
          value,
          context,
          match: matches.get(row.id),
          forJob: included.has(row.id),
          search: `${text} ${context.toLowerCase()}`,
        };
      })
      .sort(
        (a, b) =>
          Number(b.forJob) - Number(a.forJob) || (a.match?.order ?? 0) - (b.match?.order ?? 0),
      );
  }, [index, matches, jobSelection.data, contexts.data]);
  const excluded = hideUsed ? used : null;
  const required = selectedOnly ? selectedIds : null;
  const pickedOnly = !!jobId && filterJob === jobId;
  const visible = useMemo(
    () =>
      !query && !pickedOnly && !excluded && !required
        ? ranked
        : ranked.filter(
            ({ row, forJob, search }) =>
              (!pickedOnly || forJob) &&
              !excluded?.has(row.id) &&
              (!required || required.has(row.id)) &&
              search.includes(query),
          ),
    [ranked, query, pickedOnly, excluded, required],
  );
  const filterKey = `${query}-${jobId}-${pickedOnly}-${hideUsed}-${selectedOnly}`;
  if (facts.isPending)
    return (
      <p role="status" className="p-5 text-xs">
        Loading facts…
      </p>
    );
  if (facts.error)
    return (
      <p role="alert" className="p-5 text-xs text-destructive">
        {facts.error.message}
      </p>
    );
  if (!index.length)
    return (
      <div className="space-y-2 px-5 py-3 text-[13px] leading-5 text-muted-foreground">
        <p>No facts saved yet. Write on the page or import your experience into the Fact Bank.</p>
        <a
          href="/facts"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          Open Fact Bank <ArrowUpRight className="size-3.5" />
        </a>
      </div>
    );
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-2 text-xs text-muted-foreground">
        {jobId && (
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={filterJob === jobId}
              className="accent-primary"
              disabled={jobSelection.isPending || !!jobSelection.error}
              onChange={(event) => setFilterJob(event.target.checked ? jobId : undefined)}
            />
            Job picks {jobSelection.data && `(${jobSelection.data.length})`}
          </label>
        )}
        {!!used.size && (
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              className="accent-primary"
              checked={hideUsed}
              onChange={(event) => setHideUsed(event.target.checked)}
            />
            Hide used
          </label>
        )}
        <label className="flex items-center gap-1.5 has-disabled:opacity-70">
          <input
            type="checkbox"
            className="accent-primary"
            checked={selectedOnly}
            disabled={!selectedIds.size}
            onChange={(event) => setSelectedOnly(event.target.checked)}
          />
          Selected only
        </label>
        {atLimit && <p role="status">You can include up to {maxSelected} facts.</p>}
        {(jobSelection.error || contexts.error) && (
          <p role="alert" className="text-destructive">
            {jobSelection.error?.message ?? contexts.error?.message}
          </p>
        )}
      </div>
      <div className="editor-source-list" key={filterKey}>
        {!visible.length && (
          <p role="status" className="px-2 py-3 text-[13px] text-muted-foreground">
            No matching facts. Try another search or clear a filter.
          </p>
        )}
        <ul className="divide-y divide-border/70">
          {visible.slice(0, limit).map(({ row, value, context, match, forJob }) => {
            const checked = selectedIds.has(row.id);
            return (
              <li key={row.id} className="py-1">
                <label className="flex cursor-pointer gap-2.5 rounded-md px-2 py-2.5 hover:bg-muted has-checked:bg-accent has-disabled:cursor-default has-disabled:opacity-60">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-3.5 shrink-0 accent-primary"
                    checked={checked}
                    disabled={!checked && atLimit}
                    onChange={() =>
                      setSelectedFacts(
                        checked
                          ? selectedFacts.filter((id) => id !== row.id)
                          : [...selectedFacts, row.id],
                      )
                    }
                  />
                  <span className="grid min-w-0 gap-1 text-xs leading-[1.55] [overflow-wrap:anywhere]">
                    <span className="text-muted-foreground">
                      {[context, row.data.label].filter(Boolean).join(" · ")}
                    </span>
                    <span className="text-[13px]">{value}</span>
                    {match?.reason && (
                      <span className="text-accent-foreground">{match.reason}</span>
                    )}
                    {(used.has(row.id) || forJob) && (
                      <span className="flex flex-wrap items-center gap-x-2 text-[11px] font-medium text-muted-foreground">
                        {forJob && <span>Job pick</span>}
                        {used.has(row.id) && (
                          <span className="flex items-center gap-1">
                            <Check className="size-3" /> In résumé
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {visible.length > limit && (
          <Button
            size="sm"
            variant="ghost"
            className="w-full"
            onClick={() => setLimit(limit + pageSize)}
          >
            Show more ({visible.length - limit})
          </Button>
        )}
      </div>
      {prepare && selectedFacts.length > 0 && (
        <div className="flex items-center gap-2 border-t p-3">
          <Button
            size="sm"
            className="flex-1"
            aria-haspopup="dialog"
            onClick={openDialog(() => {
              const chosen = facts.data
                .filter((row) => selectedIds.has(row.id))
                .map((row) => row.data);
              prepare({
                ...factsForInsertion(
                  chosen,
                  contexts.data?.map((row) => row.data) ?? [],
                  facts.data.map((row) => row.data),
                ),
                name: `${chosen.length} selected ${chosen.length === 1 ? "fact" : "facts"}`,
              });
            })}
          >
            Review {selectedFacts.length} {selectedFacts.length === 1 ? "fact" : "facts"}{" "}
            <ArrowRight />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Clear selected facts"
            title="Clear selected facts"
            onClick={() => {
              setSelectedOnly(false);
              setSelectedFacts([]);
            }}
          >
            <X />
          </Button>
        </div>
      )}
    </>
  );
});
