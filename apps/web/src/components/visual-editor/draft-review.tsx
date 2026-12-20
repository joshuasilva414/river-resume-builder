import {
  applyDraftChoices,
  type DraftChoice,
  draftOmissions,
  hasValue,
  parseResume,
  type Resume,
  suggestDraft,
} from "@river/domain/workspace";
import { ArrowUpRight, Check, FilePlus2, LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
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
import { useJobPicks, useRecords } from "~/components/workspace/queries";
import { contentText, entryDates, entryTitle } from "./content-labels";
import { DocumentSample } from "./pdf/document-sample";
import type { EditorController } from "./use-editor-controller";

function ChoiceRow({
  part,
  omitted,
  toggle,
  compact,
  exclusive,
}: {
  part: DraftChoice;
  omitted: ReadonlySet<string>;
  toggle: (id: string) => void;
  compact: boolean;
  exclusive: boolean;
}) {
  const { node } = part;
  const title = node.kind === "group" ? entryTitle(node) : contentText(node);
  const checked = !omitted.has(node.id);
  const bullets =
    node.kind === "group"
      ? node.children.filter(
          (item) => item.kind === "field" && item.value.kind === "bullet" && hasValue(item),
        )
      : [];
  const dates = node.kind === "group" ? entryDates(node) : "";
  return (
    <>
      <label
        className={
          compact
            ? "flex max-w-full cursor-pointer items-center gap-2 text-[13px]"
            : "flex min-w-0 cursor-pointer items-start gap-2.5 py-2"
        }
      >
        <input
          type={exclusive ? "radio" : "checkbox"}
          name={exclusive ? part.sectionId : undefined}
          checked={checked}
          onChange={() => toggle(node.id)}
          aria-label={title}
          className={`size-4 shrink-0 cursor-pointer accent-primary ${compact ? "" : "mt-0.5"}`}
        />
        <span className="min-w-0 text-[13px] leading-5 [overflow-wrap:anywhere]">
          <span title={title} className={compact ? "line-clamp-2" : "font-medium"}>
            {title}
          </span>
          {!compact && (
            <span className="block text-xs text-muted-foreground">
              {dates && `${dates} · `}
              {part.origin === "library" ? "Content library" : "Fact Bank"}
              {part.picked && " · Job pick"}
            </span>
          )}
        </span>
      </label>
      {checked && bullets.length > 0 && (
        <details className="mb-2 ml-[26px]">
          <summary className="w-fit cursor-pointer text-xs font-medium text-primary hover:underline">
            {bullets.filter((b) => !omitted.has(b.id)).length} of {bullets.length}{" "}
            {bullets.length === 1 ? "bullet" : "bullets"}
          </summary>
          <div className="mt-3 grid gap-3 border-l pl-3">
            {bullets.map((bullet) => (
              <label
                key={bullet.id}
                className="flex cursor-pointer items-start gap-2 text-[13px] leading-5 [overflow-wrap:anywhere]"
              >
                <input
                  type="checkbox"
                  checked={!omitted.has(bullet.id)}
                  onChange={() => toggle(bullet.id)}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                {contentText(bullet)}
              </label>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function Review({
  resume,
  sources,
  close,
  apply,
}: {
  resume: Resume;
  sources: Parameters<typeof suggestDraft>[1];
  close: () => void;
  apply: (next: Resume) => void;
}) {
  // A background refresh must never change the proposal the user is reviewing.
  const [choices] = useState(() => suggestDraft(resume, sources));
  const [defaults] = useState(() => draftOmissions(choices));
  const [omitted, setOmitted] = useState(defaults);
  const [error, setError] = useState("");
  const next = useMemo(
    () => applyDraftChoices(resume, choices, omitted),
    [choices, resume, omitted],
  );
  function select(ids: string[], include: boolean, only?: string) {
    setError("");
    setOmitted((previous) => {
      const result = new Set(previous);
      for (const id of ids) {
        if (include && (!only || id === only)) result.delete(id);
        else result.add(id);
      }
      return result.size === defaults.size && [...result].every((id) => defaults.has(id))
        ? defaults
        : result;
    });
  }
  function submit() {
    try {
      parseResume(next);
    } catch {
      setError("This draft is too large. Choose fewer entries and try again.");
      return;
    }
    apply(next);
  }
  if (!choices.length)
    return (
      <>
        <div className="grid content-center justify-items-center gap-3 py-10 text-center">
          <h3 className="text-xl">No matching saved content yet</h3>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Add facts to your bank or choose individual items in the editor. Group each job or
            degree separately to keep its details together.
          </p>
          <Button asChild variant="outline" size="sm">
            <a href="/facts" target="_blank" rel="noreferrer">
              Open Fact Bank <ArrowUpRight />
            </a>
          </Button>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Back to editor
          </Button>
        </DialogFooter>
      </>
    );
  return (
    <>
      <div className="grid min-h-0 grid-cols-[1.22fr_1fr] gap-6">
        <DocumentSample resume={next} />
        <div className="overflow-y-auto overscroll-contain pr-3">
          {resume.job && (
            <p className="mb-4 text-[13px] leading-5 text-muted-foreground">
              Your picks and local matches for{" "}
              <strong className="font-medium text-foreground">{resume.job.title}</strong> get
              priority.
            </p>
          )}
          <div className="divide-y">
            {resume.sections.map((section) => {
              const items = choices.filter((item) => item.sectionId === section.id);
              if (!items.length) return null;
              const skills = section.key === "skills";
              const compact = skills || section.key === "contact";
              const exclusive = section.key === "summary" && items.length > 1;
              const ids = items.map(({ node }) => node.id);
              const count = ids.filter((id) => !omitted.has(id)).length;
              return (
                <fieldset key={section.id} className="min-w-0 pb-3">
                  <legend className="flex w-full items-baseline gap-2 pt-3 pb-1 font-serif text-xl">
                    {section.label}
                    {items.length > 1 && !exclusive && (
                      <>
                        <span className="font-sans text-xs text-muted-foreground tabular-nums">
                          {count} of {items.length}
                        </span>
                        <button
                          type="button"
                          className="ml-auto font-sans text-xs font-medium text-primary hover:underline"
                          aria-label={`${count ? "Clear" : "Select all"} ${section.label.toLowerCase()}`}
                          onClick={() => select(ids, !count)}
                        >
                          {count ? "Clear" : "Select all"}
                        </button>
                      </>
                    )}
                  </legend>
                  <div
                    className={compact ? `mt-1 grid gap-2.5 ${skills ? "grid-cols-2" : ""}` : ""}
                  >
                    {items.map((part) => (
                      <ChoiceRow
                        key={part.node.id}
                        part={part}
                        compact={compact}
                        exclusive={exclusive}
                        omitted={omitted}
                        toggle={(id) =>
                          exclusive ? select(ids, true, id) : select([id], omitted.has(id))
                        }
                      />
                    ))}
                    {exclusive && (
                      <label className="flex cursor-pointer items-center gap-2.5 py-2 text-[13px]">
                        <input
                          type="radio"
                          name={section.id}
                          checked={!count}
                          onChange={() => select(ids, false)}
                          className="size-4 accent-primary"
                        />
                        Skip summary
                      </label>
                    )}
                  </div>
                </fieldset>
              );
            })}
          </div>
        </div>
      </div>
      <DialogFooter className="items-center">
        {error ? (
          <p role="alert" className="mr-auto text-sm text-destructive">
            {error}
          </p>
        ) : (
          omitted !== defaults && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto"
              onClick={() => setOmitted(defaults)}
            >
              Reset choices
            </Button>
          )
        )}
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button disabled={choices.every(({ node }) => omitted.has(node.id))} onClick={submit}>
          <Check /> Use draft
        </Button>
      </DialogFooter>
    </>
  );
}

function DraftSources({
  controller: c,
  close,
}: {
  controller: EditorController;
  close: () => void;
}) {
  const library = useRecords("content");
  const facts = useRecords("fact");
  const contexts = useRecords("context");
  const picks = useJobPicks(c.resume.job?.id);
  const queries = [library, facts, contexts, picks];
  const failed = queries.filter((query) => query.error && !query.data);
  if (failed.length)
    return (
      <div className="flex items-center justify-center gap-3">
        <p role="alert" className="text-sm">
          Couldn’t load your saved content.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => failed.forEach((query) => void query.refetch())}
        >
          Try again
        </Button>
      </div>
    );
  if (!library.data || !facts.data || !contexts.data || (c.resume.job && !picks.data))
    return (
      <p
        role="status"
        className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
      >
        <LoaderCircle className="size-4 motion-safe:animate-spin" /> Matching saved content…
      </p>
    );
  return (
    <Review
      resume={c.resume}
      sources={{
        library: library.data.map((row) => row.data),
        facts: facts.data.map((row) => row.data),
        contexts: contexts.data.map((row) => row.data),
        picks: picks.data ?? [],
      }}
      close={close}
      apply={(next) => {
        const changed = c.updateResume(() => next);
        close();
        if (changed) c.notify("Added your saved content.", changed, "Undo draft");
      }}
    />
  );
}

export function DraftReview({ controller: c }: { controller: EditorController }) {
  const [open, setOpen] = useState(false);
  if (
    !open &&
    !c.resume.sections.some(
      (section) =>
        !hasValue(section) &&
        ["contact", "summary", "experiences", "educations", "skills"].includes(section.key),
    )
  )
    return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="mt-3 h-9 w-full text-primary">
          <FilePlus2 /> Suggest a draft
        </Button>
      </DialogTrigger>
      <DialogContent className="h-[min(86dvh,860px)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="pr-6 text-2xl font-medium">Suggested draft</DialogTitle>
          <DialogDescription>
            Choose what to add from your library and Fact Bank. Your existing text stays in place.
            No AI is used.
          </DialogDescription>
        </DialogHeader>
        <DraftSources controller={c} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
