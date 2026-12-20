import {
  createJobFactRanker,
  jobMatchInputKey,
  jobRefinementLimit,
  newIdentity,
  type RankedFact,
  type RankedFactGroup,
} from "@river/domain/workspace";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { requestJobFactMatches } from "~/server/workspace-jobs";
import { useRecords } from "./queries";
import { SelectFacts } from "./select-facts";
import { inputClass } from "./value-input";

const pageSize = 40;
type Selection = { selected: string[]; onChange: (ids: string[]) => void };

type Posting = { jobId: string; role: string; description: string; canRefine: boolean };
function useRankedJobFacts({ jobId, role, description, canRefine }: Posting) {
  const facts = useRecords("fact");
  const rank = useMemo(
    () => createJobFactRanker(facts.data?.map((row) => row.data) ?? []),
    [facts.data],
  );
  const posting = useMemo(() => ({ id: jobId, role, description }), [jobId, role, description]);
  const ranked = useMemo(() => rank(posting), [rank, posting]);
  const count = ranked.filter((group) => group.score > 0).length;

  // Keep retries idempotent after a lost response. Edits invalidate the entire refinement.
  const attempt = useRef<{ inputKey: string; idempotencyKey: string } | null>(null);
  const refinement = useMutation({
    gcTime: 0,
    mutationFn: async (snapshot: typeof ranked) => {
      if (!canRefine || snapshot !== ranked) throw Error("Save this posting before refining.");
      const inputKey = await jobMatchInputKey(posting, facts.data ?? []);
      if (attempt.current?.inputKey !== inputKey)
        attempt.current = { inputKey, idempotencyKey: newIdentity() };
      const result = await requestJobFactMatches({ data: { jobId, ...attempt.current } });
      attempt.current = null;
      return result;
    },
  });
  const current = refinement.variables === ranked;
  const result = current ? refinement.data : null;
  const error = current ? refinement.error?.message : null;
  const matches = result?.ok ? result.value.matches : undefined;
  const reasons = new Map(matches?.map((match) => [match.factId, match.reason]));
  const ordered = useMemo(() => {
    if (!matches?.length) return ranked;
    const order = new Map(matches.map(({ factId }, i) => [factId, i]));
    return ranked.toSorted(
      (a, b) => (order.get(a.fact.id) ?? matches.length) - (order.get(b.fact.id) ?? matches.length),
    );
  }, [ranked, matches]);

  return {
    facts,
    count,
    refinement,
    result,
    error,
    matches,
    reasons,
    ordered,
    refine: () => refinement.mutate(ranked),
  };
}

export function JobFacts({
  jobId,
  role,
  description,
  canRefine,
  selected,
  onChange,
}: Selection & Posting) {
  const contexts = useRecords("context");
  const labels = useMemo(
    () => new Map(contexts.data?.map((row) => [row.id, row.data.label])),
    [contexts.data],
  );
  const [search, setSearch] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const { facts, count, refinement, result, error, matches, reasons, ordered, refine } =
    useRankedJobFacts({ jobId, role, description, canRefine });
  const shared =
    count > jobRefinementLimit
      ? `up to ${jobRefinementLimit} matches`
      : count === 1
        ? "this match"
        : "these matches";
  const selectedIds = new Set(selected);
  const available = useMemo(() => new Set(facts.data?.map((row) => row.id)), [facts.data]);
  const query = search.trim().toLowerCase();
  const filtered = onlySelected || !!query;
  const visible = filtered
    ? ordered.flatMap((group) => {
        const members = [group.fact, ...group.duplicates].filter(
          (fact) =>
            (!onlySelected || selectedIds.has(fact.id)) &&
            (!query ||
              [fact.label, fact.value, labels.get(fact.contextId ?? "")]
                .join(" ")
                .toLowerCase()
                .includes(query)),
        );
        const [fact, ...duplicates] = members;
        return fact ? [{ ...group, fact, duplicates }] : [];
      })
    : ordered;
  const matchCount = filtered ? visible.filter((group) => group.score > 0).length : count;
  const bulkIds =
    filtered || available.size <= 500
      ? visible.flatMap(({ fact, duplicates }) => [fact.id, ...duplicates.map((row) => row.id)])
      : [];

  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-2xl font-normal">Facts for this job</h3>
        {matches?.length ? (
          <Button type="button" variant="outline" size="sm" onClick={() => refinement.reset()}>
            Use local ranking
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refinement.isPending || !canRefine || !count}
            onClick={refine}
          >
            {refinement.isPending ? "Refining…" : "Refine with AI"}
          </Button>
        )}
      </div>
      {ordered.length > 0 && (
        <div className="text-sm text-muted-foreground" role="status">
          {matches?.length ? (
            `AI highlighted ${matches.length} of ${count} local ${count === 1 ? "match" : "matches"}. Your selection is unchanged.`
          ) : !description.trim() && !role.trim() ? (
            "Enter a role or job description to rank your facts automatically."
          ) : !count ? (
            "No matching terms yet. You can still choose from all your facts."
          ) : (
            <>
              <span className="font-medium text-foreground">
                {count} local {count === 1 ? "match" : "matches"}
              </span>
              {" · "}Updates as you edit the posting.{" "}
              {canRefine
                ? `Refining sends the posting and ${shared} to your AI provider.`
                : "Save the posting to refine with AI."}
            </>
          )}
        </div>
      )}
      {result && !result.ok && (
        <p role="status" className="text-sm text-muted-foreground">
          {result.error.title}{" "}
          {result.error.code === "Unavailable" && (
            <a href="/settings" target="_blank" rel="noreferrer" className="text-primary underline">
              Open Settings
            </a>
          )}
        </p>
      )}
      {matches?.length === 0 && (
        <p role="status" className="text-sm">
          AI didn’t highlight any matches. Showing the local ranking.
        </p>
      )}
      {(error || facts.error) && (
        <p role="alert" className="text-sm text-destructive">
          {error ?? facts.error?.message}
        </p>
      )}
      {facts.isPending && <p role="status">Loading facts…</p>}
      {facts.isSuccess && !ordered.length && (
        <p className="text-sm">
          No facts yet.{" "}
          <a href="/facts" target="_blank" rel="noreferrer" className="text-primary">
            Open Fact Bank in a new tab
          </a>
        </p>
      )}
      {ordered.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            className={`${inputClass} min-w-36 flex-1`}
            aria-label="Search candidate facts"
            placeholder="Search candidate facts"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(pageSize);
            }}
          />
          <Button
            type="button"
            aria-pressed={onlySelected}
            variant={onlySelected ? "secondary" : "outline"}
            onClick={() => {
              setOnlySelected(!onlySelected);
              setLimit(pageSize);
            }}
          >
            {onlySelected ? "Show all" : `Selected (${selected.length})`}
          </Button>
          <SelectFacts visible={bulkIds} selected={selectedIds} onChange={onChange} limit={500} />
        </div>
      )}
      {ordered.length > 0 && !visible.length && (
        <p role="status" className="text-sm">
          {onlySelected && !selected.length ? "No facts selected yet." : "No matching facts."}
        </p>
      )}
      {visible.length > 0 && (
        <div
          key={matches?.length ? "ai" : "local"}
          className="max-h-[42dvh] divide-y overflow-auto overscroll-contain rounded border"
        >
          {visible.slice(0, limit).map((group, i) => (
            <div key={group.fact.id}>
              {matchCount > 0 && i === matchCount && (
                <div className="border-b bg-muted px-4 py-2 text-xs font-medium text-muted-foreground">
                  Other facts
                </div>
              )}
              <FactGroup
                group={group}
                labels={labels}
                reason={reasons.get(group.fact.id)}
                selected={selected}
                onChange={onChange}
                selectedIds={selectedIds}
              />
            </div>
          ))}
          {visible.length > limit && (
            <Button
              type="button"
              className="w-full"
              variant="ghost"
              onClick={() => setLimit(limit + pageSize)}
            >
              Show {Math.min(pageSize, visible.length - limit)} more
            </Button>
          )}
        </div>
      )}
      {selected.length >= 500 && <p role="status">You can select up to 500 facts.</p>}
      {facts.isSuccess && selected.some((id) => !available.has(id)) && (
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange(selected.filter((id) => available.has(id)))}
        >
          Remove unavailable selections
        </Button>
      )}
    </section>
  );
}

function FactGroup({
  group,
  labels,
  reason,
  selected,
  onChange,
  selectedIds,
}: Selection & {
  group: RankedFactGroup;
  labels: Map<string, string>;
  reason?: string;
  selectedIds: Set<string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const { fact, duplicates, reasons } = group;
  const hiddenSelected = duplicates.filter((row) => selectedIds.has(row.id)).length;
  function option(row: RankedFact) {
    const checked = selectedIds.has(row.id);
    return (
      <label
        key={row.id}
        className={`flex cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-muted ${checked ? "bg-accent" : ""}`}
      >
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 accent-primary"
          checked={checked}
          disabled={!checked && selected.length >= 500}
          onChange={(e) =>
            onChange(
              e.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id),
            )
          }
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="block text-xs text-muted-foreground">
            {[row.label, labels.get(row.contextId ?? "")].filter(Boolean).join(" · ")}
          </span>
          {row.value}
          {row === fact && reason && (
            <span className="mt-1 block text-sm text-primary">AI · {reason}</span>
          )}
          {row === fact &&
            reasons.map((text) => (
              <span key={text} className="mt-1 block text-xs text-primary">
                {text}
              </span>
            ))}
        </span>
      </label>
    );
  }
  return (
    <>
      {option(fact)}
      {!!duplicates.length && (
        <Button
          type="button"
          variant="link"
          size="xs"
          className="mb-2 ml-9"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Hide" : "Show"} {duplicates.length} more{" "}
          {duplicates.length === 1 ? "entry" : "entries"}
          {hiddenSelected > 0 && ` · ${hiddenSelected} selected`}
        </Button>
      )}
      {expanded && <div className="ml-5 divide-y border-l">{duplicates.map(option)}</div>}
    </>
  );
}
