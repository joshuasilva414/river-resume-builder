import {
  applySuggestion,
  type ContentNode,
  findContent,
  newIdentity,
  parseResume,
  type SuggestionResult,
  suggestionInputKey,
} from "@river/domain/workspace";
import { ChevronDown, FileCheck, Layers, LocateFixed, Sparkles, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { ValueText } from "~/components/workspace/value-input";
import { requestWorkspaceSuggestions } from "~/server/workspace-analysis-functions";
import { contentText } from "./content-labels";
import { FactChoices, SourceSearch } from "./fact-choices";
import type { EditorController } from "./use-editor-controller";

function WordingFacts({
  resume,
  selected,
  setSelected,
  disabled,
}: {
  resume: EditorController["resume"];
  selected: string[];
  setSelected: (next: string[]) => void;
  disabled: boolean;
}) {
  const [search, setSearch] = useState("");
  return (
    <Popover.Root onOpenChange={() => setSearch("")}>
      <Popover.Trigger asChild>
        <Button size="sm" variant="outline" className="w-full" disabled={disabled}>
          <FileCheck />
          {selected.length
            ? `${selected.length} ${selected.length === 1 ? "fact" : "facts"} included`
            : "Include facts"}
          <ChevronDown className="ml-auto" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="Facts for wording"
          className="editor-popover flex h-[min(70dvh,580px)] w-[370px] flex-col"
          side="left"
          align="center"
          collisionPadding={16}
          sideOffset={12}
        >
          <div className="space-y-3 px-5 pt-5">
            <h3 className="text-xl font-medium">Facts for wording</h3>
            <SourceSearch
              label="Search facts for wording"
              placeholder="Search facts or context"
              value={search}
              onChange={setSearch}
            />
          </div>
          <FactChoices
            job={resume.job}
            sections={resume.sections}
            query={search.trim().toLowerCase()}
            selectedFacts={selected}
            setSelectedFacts={setSelected}
            maxSelected={100}
          />
          <div className="mt-auto flex items-center gap-2 border-t px-5 py-3">
            <span role="status" className="mr-auto text-xs text-muted-foreground">
              {selected.length} selected
            </span>
            {selected.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                Clear
              </Button>
            )}
            <Popover.Close asChild>
              <Button size="sm">Done</Button>
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function BlockValues({ node }: { node: ContentNode }) {
  return node.kind === "field" ? (
    <div className="space-y-1">
      <span className="text-[10px] uppercase text-muted-foreground">{node.label}</span>
      <p className="text-xs leading-5">
        <ValueText value={node.value} />
      </p>
    </div>
  ) : (
    <div className="space-y-3">
      {node.children.map((child) => (
        <BlockValues key={child.id} node={child} />
      ))}
    </div>
  );
}
export function SuggestionPanel({
  id,
  controller: c,
}: {
  id: string;
  controller: EditorController;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => close.current?.focus({ preventScroll: true }), []);
  const [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState<"library" | "wording" | null>(null),
    [error, setError] = useState<string | null>(null),
    [result, setResult] = useState<SuggestionResult | null>(null),
    [preview, setPreview] = useState<number | null>(null);
  const target = c.suggestionTarget
    ? findContent(c.resume.sections, c.suggestionTarget)
    : undefined;
  const stale =
    !!result &&
    (result.targetId !== target?.id ||
      result.inputKey !== suggestionInputKey(target, c.resume.job));
  const request = async (wording: boolean) => {
    if (!target) return;
    setBusy(wording ? "wording" : "library");
    setError(null);
    setPreview(null);
    setResult(null);
    try {
      const response = await requestWorkspaceSuggestions({
        data: {
          documentId: id,
          idempotencyKey: newIdentity(),
          targetId: target.id,
          resume: c.resume,
          factIds: wording ? selected : [],
          wording,
        },
      });
      if (!response.ok) throw Error(response.error.title);
      setResult(response.value);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to request suggestions.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <aside
      className="visual-inspector space-y-4 [overflow-wrap:anywhere]"
      aria-label="Contextual suggestions"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">Suggestions</p>
        <Button
          ref={close}
          size="icon-sm"
          variant="ghost"
          aria-label="Close suggestions"
          onClick={() => {
            c.setSuggestionTarget(null);
            if (c.content) c.reveal(c.content.id);
          }}
        >
          <X />
        </Button>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[22px] font-medium">{target?.label ?? "Block removed"}</h2>
          {target && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Show block on page"
              title="Show block on page"
              onClick={() => c.reveal(target.id)}
            >
              <LocateFixed />
            </Button>
          )}
        </div>
        {target && (
          <p className="line-clamp-3 text-[13px] leading-5 text-muted-foreground">
            {contentText(target) || "This block is empty."}
          </p>
        )}
      </div>
      <Button
        className="w-full"
        size="sm"
        variant="outline"
        disabled={!!busy || !target}
        onClick={() => void request(false)}
      >
        <Layers />
        {busy === "library" ? "Checking library…" : "Find library alternatives"}
      </Button>
      <section className="space-y-2.5 border-t pt-4">
        <h3 className="font-sans text-sm font-semibold tracking-normal">AI wording</h3>
        <p className="text-xs leading-5 text-muted-foreground">
          {c.resume.job
            ? `Use this block and the posting for ${c.resume.job.title}. `
            : "Use this block as a starting point. "}
          Add facts for more context.
        </p>
        <WordingFacts
          resume={c.resume}
          selected={selected}
          setSelected={setSelected}
          disabled={!!busy || !target}
        />
        <Button
          className="w-full"
          size="sm"
          disabled={!!busy || !target}
          onClick={() => void request(true)}
        >
          <Sparkles />
          {busy === "wording" ? "Requesting…" : "Suggest wording"}
        </Button>
      </section>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {stale && (
        <p
          role="alert"
          className="rounded bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100"
        >
          The target or job changed. These previews cannot be applied. Request fresh suggestions.
        </p>
      )}
      {result && !result.alternatives.length && (
        <p className="rounded border p-3 text-xs leading-5 text-muted-foreground">
          No applicable alternatives were found for this block. You can edit directly or save more
          reusable content.
        </p>
      )}
      {result?.alternatives.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Alternatives are immutable positions within one retained run.
        <article className="space-y-3 rounded border p-3" key={`${result.runId}:${index}`}>
          <button
            type="button"
            aria-expanded={preview === index}
            className="w-full space-y-1 text-left"
            onClick={() => setPreview(preview === index ? null : index)}
          >
            <span className="block text-xs text-muted-foreground">
              {item.source === "library" ? "Library" : "AI wording"}
            </span>
            <p className="text-sm font-medium">{item.title}</p>
            <p className="text-xs leading-5 text-muted-foreground">{item.explanation}</p>
            <span className="text-xs text-primary">
              {preview === index ? "Hide preview" : "Preview change"}
            </span>
          </button>
          {preview === index && (
            <>
              <div className="space-y-3 border-t pt-3">
                <p className="text-xs font-medium">Before</p>
                {target && <BlockValues node={target} />}
                <p className="border-t pt-3 text-xs font-medium">After</p>
                <BlockValues node={item.replacement} />
              </div>
              <Button
                size="sm"
                className="w-full"
                disabled={stale}
                onClick={() => {
                  try {
                    const next = applySuggestion(c.resume, result, index);
                    parseResume(next);
                    const change = c.updateResume(() => next);
                    if (change) {
                      c.setSuggestionTarget(null);
                      c.reveal(result.targetId);
                      c.notify("Suggestion applied.", change, "Undo suggestion");
                    }
                  } catch (error) {
                    setError(
                      error instanceof Error && error.name !== "ZodError"
                        ? error.message
                        : "This change doesn’t fit the document. Try a smaller block.",
                    );
                  }
                }}
              >
                Apply to this block
              </Button>
            </>
          )}
        </article>
      ))}
    </aside>
  );
}
