import { newId } from "@river/domain";
import {
  type CandidateFact,
  type FactContext,
  factsFromLines,
  lineKindSchema,
  newIdentity,
  populated,
} from "@river/domain/workspace";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { getSource } from "~/server/functions";
import { importWorkspaceFacts } from "~/server/workspace";
import { requestFactImport } from "~/server/workspace-ai";
import { submitExtractedSource } from "~/server/workspace-sources";
import { fileBase64, type ParsedFile, parseCandidateFile } from "./browser-import";
import { ImportPreview } from "./import-preview";
import { inputClass } from "./value-input";

export default function FactImport({ sourceId }: { sourceId?: string }) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("Imported candidate information");
  const [file, setFile] = useState<ParsedFile | null>(null);
  const [facts, setFacts] = useState<CandidateFact[]>([]);
  const [contexts, setContexts] = useState<FactContext[]>([]);
  const [included, setIncluded] = useState<string[]>([]);
  const [kind, setKind] = useState<(typeof lineKindSchema.options)[number]>("bullet");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saveSource, setSaveSource] = useState(true);
  const [showSource, setShowSource] = useState(false);
  const [sourceSaved, setSourceSaved] = useState(!!sourceId);
  const [identity] = useState(() => ({
    sourceId: sourceId ?? newId(),
    sourceKey: newIdentity(),
    importKey: newIdentity(),
  }));
  const source = useQuery({
    queryKey: ["source", sourceId],
    enabled: !!sourceId,
    queryFn: async () => {
      if (!sourceId) throw Error("Select a source.");
      const result = await getSource({ data: { id: sourceId } });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const content = sourceId ? (source.data?.extraction?.text ?? "") : text;
  const selectedIds = new Set(included);
  const selected = facts.filter((fact) => selectedIds.has(fact.id));
  const used = new Set(selected.map((fact) => fact.contextId));
  const activeContexts = contexts.filter((context) => used.has(context.id));
  const retain = saveSource && !!(file || content.trim());
  const incomplete = selected.find((fact) => !populated(fact.value) || !fact.label.trim());
  const issue = incomplete
    ? "Edit or deselect incomplete facts."
    : activeContexts.some((context) => !context.label.trim())
      ? "Name each selected context."
      : retain && !sourceSaved && (!title.trim() || title.length > 200)
        ? "Enter a source title of up to 200 characters."
        : null;

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Import failed. Your edits are preserved.");
    } finally {
      setBusy(null);
    }
  }

  function preview(rows: CandidateFact[], groups: FactContext[]) {
    setShowSource(false);
    setFacts(rows);
    setContexts(groups);
    setIncluded(rows.map((fact) => fact.id));
    setError(null);
  }

  async function save() {
    if (retain && !sourceSaved) {
      const result = await submitExtractedSource({
        data: {
          id: identity.sourceId,
          idempotencyKey: identity.sourceKey,
          title,
          filename: file?.original.name ?? "pasted-text.txt",
          mime: file?.mime ?? "text/plain",
          text: content,
          parser: file?.parser ?? "pasted-text",
          parserVersion: file?.parserVersion ?? "1",
          originalBase64: file ? await fileBase64(file.original) : undefined,
          provenanceUrl: null,
          note: "",
        },
      });
      if (!result.ok) throw Error(result.error.title);
      setSourceSaved(true);
      void client.invalidateQueries({ queryKey: ["sources"] });
    }
    const result = await importWorkspaceFacts({
      data: {
        idempotencyKey: identity.importKey,
        contexts: activeContexts,
        facts: selected.map((fact) => ({
          ...fact,
          sourceId: retain || sourceSaved ? identity.sourceId : null,
        })),
      },
    });
    if (!result.ok) throw Error(result.error.title);
    await Promise.all(
      ["fact", "context"].map((kind) =>
        client.invalidateQueries({ queryKey: ["workspace", kind] }),
      ),
    );
    setSaved(true);
  }

  if (saved)
    return (
      <div className="space-y-4 p-5 lg:p-10">
        <h1 className="font-serif font-normal text-4xl">
          Added {selected.length} {selected.length === 1 ? "fact" : "facts"}.
        </h1>
        <p className="text-muted-foreground">
          Select facts in your Fact Bank to create reusable content.
        </p>
        <Button asChild>
          <a href="/facts">Open Fact Bank</a>
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-10">
      <header className="border-b pb-5">
        <a href="/facts" className="text-xs text-muted-foreground">
          FACT BANK / IMPORT
        </a>
        <h1 className="mt-2 font-serif font-normal text-4xl">Import facts</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Review and edit your selection before adding it to the Fact Bank.
        </p>
      </header>
      <fieldset
        disabled={!!busy}
        className="grid min-w-0 gap-6 lg:grid-cols-[minmax(300px,0.9fr)_minmax(360px,1.6fr)]"
      >
        <section className="flex min-w-0 flex-col gap-3 self-start rounded bg-muted/40 p-4 sm:p-5">
          {!!facts.length && (
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              aria-expanded={showSource}
              onClick={() => setShowSource(!showSource)}
            >
              {showSource ? "Hide source" : "View source"}
            </Button>
          )}
          <div
            className={`flex-col gap-4 ${facts.length && !showSource ? "hidden lg:flex" : "flex"}`}
          >
            {sourceId ? (
              <p>
                {source.error?.message ??
                  (source.isPending
                    ? "Loading source…"
                    : source.data?.extraction
                      ? "Saved source"
                      : "This source has no retained text.")}
              </p>
            ) : (
              <>
                {file ? (
                  <div className="flex flex-wrap items-center gap-1 text-sm">
                    <span className="min-w-0 flex-1 truncate">{file.original.name}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={sourceSaved || !!facts.length}
                      onClick={() => {
                        setFile(null);
                        setTitle("Imported candidate information");
                      }}
                    >
                      Keep text only
                    </Button>
                  </div>
                ) : (
                  <label className="flex flex-col gap-2 text-sm">
                    Source document
                    <input
                      className="w-full min-w-0 text-xs file:mr-3 file:rounded file:border file:bg-background file:px-3 file:py-2 file:text-sm"
                      type="file"
                      accept=".pdf,.docx,.txt,.md,.markdown"
                      disabled={sourceSaved || !!facts.length}
                      onChange={(event) => {
                        const chosen = event.target.files?.[0];
                        if (!chosen) return;
                        event.target.value = "";

                        void run("Reading document…", async () => {
                          const parsed = await parseCandidateFile(chosen);
                          setFile(parsed);
                          setText(parsed.text);
                          setTitle(chosen.name);
                        });
                      }}
                    />
                  </label>
                )}

                {file?.warnings.map((warning) => (
                  <p key={warning} role="status" className="text-sm text-muted-foreground">
                    {warning}
                  </p>
                ))}
              </>
            )}
            <label className="flex flex-col gap-2 text-sm">
              Extracted or pasted text
              <textarea
                className={`${inputClass} min-h-40 resize-y leading-6`}
                placeholder="Paste one skill or accomplishment per line, or paste a résumé…"
                value={content}
                readOnly={sourceSaved || !!facts.length}
                onChange={(event) => setText(event.target.value)}
              />
            </label>
          </div>
          {!sourceSaved && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={saveSource}
                  onChange={(event) => setSaveSource(event.target.checked)}
                />
                Save original and extracted text to Sources
              </label>
              {retain && (
                <label className="text-sm">
                  Source title
                  <input
                    className={`${inputClass} mt-1`}
                    maxLength={200}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </label>
              )}
            </>
          )}
          {facts.length ? (
            <p className="text-xs text-muted-foreground">Clear the preview to change the source.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Fact type for each line"
                  className={`${inputClass} min-w-24 flex-1`}
                  value={kind}
                  onChange={(e) => setKind(lineKindSchema.parse(e.target.value))}
                >
                  <option value="bullet">Bullets</option>
                  <option value="skill">Skills</option>
                  <option value="text">Text</option>
                </select>
                <Button
                  disabled={!content.trim()}
                  onClick={() => {
                    try {
                      preview(factsFromLines(content, kind), contexts);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : "Check your source text.");
                    }
                  }}
                >
                  Preview lines
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Create one fact per nonempty line in your browser. Up to 500 lines.
              </p>
              <Button
                variant="outline"
                disabled={!content.trim() || content.length > 150000}
                onClick={() =>
                  run("Proposing facts…", async () => {
                    const result = await requestFactImport({
                      data: { text: content, idempotencyKey: newIdentity() },
                    });
                    if (!result.ok) throw Error(result.error.title);
                    preview(result.value.preview.facts, [
                      ...contexts,
                      ...result.value.preview.contexts,
                    ]);
                  })
                }
              >
                Propose facts with AI
              </Button>
              <p className="text-xs text-muted-foreground">
                Sends the text to your configured AI provider. Limit 150,000 characters.
              </p>
            </>
          )}
        </section>
        <ImportPreview
          facts={facts}
          contexts={contexts}
          selected={selectedIds}
          setFacts={setFacts}
          setContexts={setContexts}
          setSelected={setIncluded}
          reset={() => preview([], [])}
        />
      </fieldset>
      {(!!facts.length || busy || error) && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t bg-background py-3">
          {(error || issue) && (
            <p role="alert" className="text-sm text-destructive">
              {error ?? issue}
            </p>
          )}
          <span role="status" className="mr-auto text-sm">
            {busy ?? `${selected.length} of ${facts.length} selected`}
          </span>
          {!!facts.length && (
            <Button
              disabled={!!busy || !selected.length || !!issue}
              onClick={() => run("Saving selected facts…", save)}
            >
              Add to Fact Bank
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
