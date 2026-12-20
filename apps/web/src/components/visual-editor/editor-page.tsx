import { blankResume, newIdentity } from "@river/domain/workspace";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { loadTemplate, useRecordCommands } from "~/components/workspace/queries";
import type { WorkspaceUser } from "~/components/workspace-shell";
import { getWorkspaceRecord } from "~/server/workspace";
import { AreaSelection } from "./area-selection";
import { VisualCanvas } from "./canvas";
import { CanvasFooter, EditorShortcuts } from "./canvas-footer";
import { ConflictNotice } from "./conflict-notice";
import { ContentPanel } from "./content-panel";
import { DocumentReader } from "./document-reader";
import { EditorHeader } from "./editor-header";
import { useEditorKeys } from "./editor-keys";
import { EditorOutline } from "./editor-outline";
import { HistoryPanel } from "./history-panel";
import { documentFonts } from "./pdf/fonts";
import { PageFit } from "./pdf/page-fit";
import { ProofView } from "./pdf/proof-view";
import type { PdfSelection } from "./pdf/selection";
import { useEditorPdf } from "./pdf/use-pdf";
import { ScorePanel } from "./score-panel";
import { TemplateInspector } from "./template-inspector";
import type { EditorRecord } from "./use-draft";
import { useEditorController } from "./use-editor-controller";
import "./editor.css";

export default function EditorPage({
  id,
  kind,
  user,
}: {
  id: string;
  kind: "template" | "resume";
  user: WorkspaceUser & { id: string };
}) {
  const record = useQuery({
    queryKey: ["workspace", kind, id],
    // A remounted editor must start with the latest revision, including saves made on the way out.
    gcTime: 0,
    queryFn: async () => {
      const result = await getWorkspaceRecord({ data: { id, kind } });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  if (record.isPending) return <p className="p-10">Loading document…</p>;
  if (record.error && !record.data)
    return (
      <div className="space-y-4 p-10">
        <h1 className="font-serif text-3xl">Document unavailable</h1>
        <p role="alert">{record.error.message}</p>
        <p>Documents from the previous editor remain in the read-only archive.</p>
        <a href={kind === "resume" ? "/resumes" : "/templates"} className="mr-4 text-primary">
          Back to documents
        </a>
        <a href="/archive" className="text-primary">
          Open archive
        </a>
      </div>
    );
  if (!record.data || record.data.kind !== kind)
    return <p className="p-10">This is a different record type.</p>;
  const initial = record.data;
  return initial.kind === "template" || initial.kind === "resume" ? (
    <DocumentEditor key={id} initial={initial} user={user} />
  ) : null;
}

const fontRules = documentFonts
  .flatMap((family) =>
    family.fonts.map(
      (font) =>
        `@font-face{font-family:'${family.family}';src:url('${font.src}') format('woff');font-weight:${font.fontWeight};font-style:${font.fontStyle};font-display:swap}`,
    ),
  )
  .join("\n");

function useViewport() {
  const [size, setSize] = useState<"small" | "compact" | "wide">();
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const wide = window.matchMedia("(min-width: 1200px)");
    const update = () => setSize(wide.matches ? "wide" : desktop.matches ? "compact" : "small");
    update();
    desktop.addEventListener("change", update);
    wide.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      wide.removeEventListener("change", update);
    };
  }, []);
  return size;
}

function DocumentEditor({
  initial,
  user,
}: {
  initial: EditorRecord;
  user: WorkspaceUser & { id: string };
}) {
  const viewport = useViewport();
  const desktop = viewport === "compact" || viewport === "wide";
  const c = useEditorController(initial, user.id);
  const records = useRecordCommands();
  const [area, setArea] = useState(false);
  const [canvasScale, setCanvasScale] = useState<"fit" | number>("fit");
  const [fit, setFit] = useState(1);
  const [preview, setPreview] = useState(false);
  const lastPreviewField = useRef<typeof c.content>(undefined);
  const [previewField, setPreviewField] = useState<string>();
  const [focused, setFocused] = useState(false);
  const [history, setHistory] = useState<"export" | "versions" | null>(null);
  const [scorecard, setScorecard] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pdf, tracking, track } = useEditorPdf(
    c.resume,
    !!desktop,
    preview || history === "export" || (scorecard && c.mode === "resume"),
  );
  function editFromPdf({ id, caret }: PdfSelection) {
    setHistory(null);
    setPreview(false);
    c.reveal(id, true, caret);
  }
  useEditorKeys(c, {
    enabled: desktop && !history && !scorecard && !shortcuts,
    preview,
    help: () => setShortcuts(true),
    exitPreview: () => setPreview(false),
    onEscape: () => {
      if (area) setArea(false);
      else if (c.suggestionTarget) {
        c.setSuggestionTarget(null);
        if (c.content) c.reveal(c.content.id);
      } else if (focused) setFocused(false);
      else c.setSelection([]);
    },
  });
  const drag = c.commands.drag;
  useEffect(() => () => drag.current?.(), [drag]);
  const [creating, setCreating] = useState(false);
  const createResume = async () => {
    setCreating(true);
    setError(null);
    try {
      if (!(await c.draft.flush())) return;
      const saved = await loadTemplate(initial.id);
      const id = newIdentity(),
        resume = blankResume(
          saved.data,
          initial.id,
          saved.revision,
          `${saved.data.name.slice(0, 233)} résumé`,
        );
      await records.save.mutateAsync({
        id,
        revision: 0,
        idempotencyKey: newIdentity(),
        payload: { kind: "resume", data: resume },
      });
      window.location.assign(`/resumes/${id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to create résumé.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="visual-workspace">
      <style>{fontRules}</style>
      <EditorHeader
        user={user}
        controller={c}
        preview={preview}
        onPreview={(next) => {
          if (next) {
            const field =
              c.selection.length === 1 && c.content?.kind === "field" ? c.content : undefined;
            // Simply toggling views should preserve the last reading position.
            setPreviewField(field !== lastPreviewField.current ? field?.id : undefined);
            lastPreviewField.current = field;
          }
          c.setEditing(null);
          setArea(false);
          setPreview(next);
        }}
        onVersions={() => setHistory("versions")}
        onExport={() => setHistory("export")}
        onScore={() => setScorecard(true)}
        onCreate={() => void createResume()}
        creating={creating}
      />
      {c.draft.status === "conflict" ? (
        <ConflictNotice id={initial.id} controller={c} />
      ) : (
        (error || c.commandError || c.draft.error || c.draft.storageError) && (
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-b bg-amber-50 px-6 py-2 text-[13px] text-amber-950 dark:bg-amber-950 dark:text-amber-100">
            <p role="alert">{c.draft.error ?? error ?? c.commandError ?? c.draft.storageError}</p>
            {!c.draft.error && (error || c.commandError) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setError(null);
                  c.setCommandError(null);
                }}
              >
                Dismiss
              </Button>
            )}
            {c.draft.error && (
              <Button size="sm" variant="outline" onClick={() => void c.draft.retry()}>
                Retry saving
              </Button>
            )}
          </div>
        )
      )}
      {c.mode === "resume" && (
        <HistoryPanel
          id={initial.id}
          controller={c}
          view={history}
          desktop={desktop}
          onViewChange={setHistory}
          pdf={pdf}
          edit={editFromPdf}
        />
      )}
      {scorecard && (
        <ScorePanel
          id={initial.id}
          ownerId={user.id}
          controller={c}
          resumePdf={pdf}
          edit={(selection) => {
            setScorecard(false);
            editFromPdf(selection);
          }}
          onClose={() => setScorecard(false)}
        />
      )}

      {shortcuts && (
        <EditorShortcuts resume={c.mode === "resume"} onClose={() => setShortcuts(false)} />
      )}
      {viewport === "small" && (
        <DocumentReader resume={c.resume} template={c.mode === "template"} />
      )}
      {desktop && (
        <>
          <div className="editor-layout" hidden={preview} data-focused={focused || undefined}>
            {viewport === "wide" && <EditorOutline controller={c} compact={false} />}
            <main className="editor-center">
              <AreaSelection
                active={area}
                enabled={c.mode === "template"}
                selection={c.selection}
                onSelection={c.setSelection}
              >
                <VisualCanvas
                  commands={c.commands}
                  paperRef={c.paper}
                  scale={canvasScale}
                  fit={fit}
                  onFit={setFit}
                />
              </AreaSelection>
              {c.notice && (
                <div role="status" className="editor-notice">
                  <span>{c.notice.message}</span>
                  {c.notice.undoTarget && c.notice.undoTarget === c.draft.payload && (
                    <button
                      type="button"
                      className="shrink-0 font-semibold underline underline-offset-2"
                      aria-label={c.notice.undoLabel}
                      onClick={c.draft.undo}
                    >
                      Undo
                    </button>
                  )}
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Dismiss notice"
                    onClick={c.dismissNotice}
                  >
                    <X />
                  </Button>
                </div>
              )}
              <CanvasFooter
                controller={c}
                pageFit={
                  c.mode === "resume" && (
                    <PageFit
                      pdf={pdf}
                      active={tracking}
                      track={track}
                      jump={(id) => c.reveal(id)}
                      edit={editFromPdf}
                    />
                  )
                }
                scale={canvasScale}
                fit={fit}
                onScale={setCanvasScale}
                focused={focused}
                onFocus={() => setFocused(!focused)}
                compact={viewport === "compact"}
                area={area}
                onArea={setArea}
                onHelp={() => setShortcuts(true)}
              />
            </main>
            {c.mode === "template" ? (
              <TemplateInspector controller={c} />
            ) : (
              <ContentPanel id={initial.id} controller={c} />
            )}
          </div>
          <ProofView
            pdf={pdf}
            open={preview}
            fieldId={previewField}
            onEdit={c.mode === "resume" ? editFromPdf : undefined}
          />
        </>
      )}
    </div>
  );
}
