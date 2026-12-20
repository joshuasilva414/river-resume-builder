import { canonicalJson, fingerprint } from "@river/domain";
import { newIdentity, type Resume, type SaveRecord } from "@river/domain/workspace";
import { useQuery } from "@tanstack/react-query";
import { Check, Columns2, Download, FileText, History, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { fileBase64 } from "~/components/workspace/browser-import";
import { useRecordCommands } from "~/components/workspace/queries";
import { inputClass } from "~/components/workspace/value-input";
import { getVersionSummaries, getWorkspaceRecord } from "~/server/workspace";
import { getWorkspaceExports } from "~/server/workspace-export-functions";
import { useDialogFocus } from "./editor-keys";
import { RetryPdf } from "./pdf/retry-pdf";
import type { PdfSelection } from "./pdf/selection";
import type { GeneratedPdf, usePdf } from "./pdf/use-pdf";
import type { EditorController } from "./use-editor-controller";
import { VersionReview } from "./version-review";

type HistoryView = "versions" | "export" | null;
type PendingExport = { id: string; version: SaveRecord; pdf: GeneratedPdf };
export function HistoryPanel({
  id,
  controller: c,
  view,
  onViewChange,
  desktop,
  pdf,
  edit,
}: {
  id: string;
  controller: EditorController;
  view: HistoryView;
  onViewChange: (view: HistoryView) => void;
  desktop: boolean;
  pdf: ReturnType<typeof usePdf>;
  edit: (selection: PdfSelection) => void;
}) {
  const exporting = view === "export" && desktop;
  const dialogFocus = useDialogFocus();
  const commands = useRecordCommands();
  const versions = useQuery({
    queryKey: ["workspace", "version", id],
    enabled: view === "versions",
    queryFn: async () => {
      const result = await getVersionSummaries({ data: id });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const exports = useQuery({
    queryKey: ["workspace", "exports", id],
    enabled: view === "versions",
    queryFn: async () => {
      const result = await getWorkspaceExports({ data: id });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const [name, setName] = useState(""),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<PendingExport | null>(null),
    [message, setMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState<PendingExport | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const close = () => {
    setError(null);
    setMessage(null);
    setConfirmRestore(null);
    setCompleted(null);
    onViewChange(null);
  };
  const [pendingVersion, setPendingVersion] = useState<SaveRecord | null>(null);
  const capture = async (snapshot: Resume, name: string): Promise<SaveRecord> => {
    if (!(await c.draft.flush()))
      throw Error("Resolve the save status before capturing a version.");
    const saved = await getWorkspaceRecord({ data: { kind: "resume", id } });
    if (
      !saved.ok ||
      saved.value.kind !== "resume" ||
      canonicalJson(saved.value.data) !== canonicalJson(snapshot)
    )
      throw Error("The draft changed while it was being saved. Try again with the current draft.");
    return {
      id: newIdentity(),
      revision: 0,
      idempotencyKey: newIdentity(),
      payload: {
        kind: "version",
        data: { version: 1, name, resumeId: id, draftRevision: saved.value.revision, snapshot },
      },
    };
  };
  const saveVersion = async () => {
    setMessage(null);
    setBusy(true);
    setError(null);
    try {
      const input =
        pendingVersion ??
        (await capture(structuredClone(c.resume), name.trim() || "Saved version"));
      setPendingVersion(input);
      await commands.save.mutateAsync(input);
      setPendingVersion(null);
      setName("");
      setMessage("Version saved.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save version.");
    } finally {
      setBusy(false);
    }
  };
  const exportPdf = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      let attempt = pending;
      if (!attempt) {
        if (!pdf.fresh || !pdf.result)
          throw Error("Wait for a current PDF that passes the text check.");
        const frozen = pdf.result;
        attempt = {
          id: newIdentity(),
          pdf: frozen,
          version: await capture(
            structuredClone(frozen.input),
            `PDF · ${new Date().toLocaleString()}`,
          ),
        };
        setPending(attempt);
      }
      await commands.save.mutateAsync(attempt.version);
      const file = attempt.pdf;
      const response = await fetch("/api/v2/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: attempt.id,
          versionId: attempt.version.id,
          idempotencyKey: attempt.id,
          pdfBase64: await fileBase64(file.blob),
          metadata: {
            renderer: file.renderer,
            fonts: file.fonts,
            text: file.text,
            pages: file.pages,
            byteLength: file.blob.size,
            digest: await fingerprint(new Uint8Array(await file.blob.arrayBuffer())),
            warnings: file.warnings,
          },
        }),
      });
      if (!response.ok) {
        const result: unknown = await response.json().catch(() => null);
        throw Error(
          result &&
            typeof result === "object" &&
            "title" in result &&
            typeof result.title === "string"
            ? result.title
            : "PDF upload failed. The exact generated file remains available to retry in this tab.",
        );
      }
      const receipt: unknown = await response.json();
      if (
        !receipt ||
        typeof receipt !== "object" ||
        !("id" in receipt) ||
        receipt.id !== attempt.id ||
        !("state" in receipt) ||
        receipt.state !== "Complete"
      )
        throw Error("Could not confirm the saved PDF. Retry the upload in this tab.");
      setPending(null);
      setCompleted(attempt);
      // Download the frozen bytes only once storage confirms the matching archive.
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = pdfFileName(file.input.name);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      // History may already be cached from a previous export in this session.
      await exports.refetch();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to archive this PDF.");
    } finally {
      setBusy(false);
    }
  };
  function restore(snapshot: Resume) {
    const changed = c.updateResume(() => snapshot);
    c.setSelection([]);
    c.setEditing(null);
    c.setSuggestionTarget(null);
    close();
    if (changed) {
      c.notify("Version restored.", changed, "Undo restore");
      void c.draft.flush();
    }
  }

  const file = completed?.pdf ?? pending?.pdf ?? (pdf.fresh ? pdf.result : null);
  return (
    <Dialog
      open={view !== null}
      onOpenChange={(next) => {
        if (!next && !busy) close();
      }}
    >
      {confirmRestore && desktop && view === "versions" ? (
        <DialogContent
          {...dialogFocus}
          key="compare"
          className="max-h-[88dvh] min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-4xl"
        >
          <VersionReview
            resumeId={id}
            versionId={confirmRestore}
            current={c.resume}
            cancel={() => setConfirmRestore(null)}
            restore={restore}
          />
        </DialogContent>
      ) : (
        <DialogContent
          {...dialogFocus}
          showCloseButton={!busy}
          className="max-h-[86dvh] overflow-y-auto sm:max-w-xl"
        >
          <DialogHeader>
            <DialogTitle className="pr-6 text-2xl font-medium">
              {exporting ? (completed ? "PDF saved" : "Export PDF") : "Versions and downloads"}
            </DialogTitle>
            <DialogDescription>
              {exporting
                ? completed
                  ? "Your download has started. You can download the same file again from Versions."
                  : "River saves a copy of the exact PDF with this résumé before downloading it."
                : desktop
                  ? "Compare a saved version before restoring it, or download a saved PDF."
                  : "Download PDFs you saved on desktop."}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-approved">
              {message}
            </p>
          )}
          {exporting ? (
            <>
              <div className="flex items-center gap-3 rounded-lg bg-muted p-4">
                <FileText className="size-7 shrink-0 text-primary" />
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-semibold">
                    {pdfFileName(file?.input.name ?? c.resume.name)}
                  </p>
                  <p
                    role="status"
                    className="flex items-center gap-1 text-xs text-muted-foreground"
                  >
                    {file ? (
                      <>
                        {completed && <Check className="size-3.5 text-approved" />}
                        {file.pages} {file.pages === 1 ? "page" : "pages"} ·{" "}
                        {Math.ceil(file.blob.size / 1024)} KB · Text checked
                      </>
                    ) : pdf.error ? (
                      <span className="text-destructive">{pdf.error}</span>
                    ) : (
                      <>
                        <LoaderCircle className="size-3.5 motion-safe:animate-spin" /> Rendering PDF
                        and checking text…
                      </>
                    )}
                  </p>
                </div>
              </div>
              {pending && !busy && (
                <p className="text-sm">
                  The earlier upload is incomplete. Retry to save that exact file, or discard it to
                  use your current draft.
                </p>
              )}
              {!completed && !!file?.warnings.length && (
                <details className="text-sm" open>
                  <summary className="cursor-pointer font-medium">
                    Review before exporting ({file.warnings.length})
                  </summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                    {[...new Set(file.warnings)].map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="flex items-center justify-end gap-2">
                {completed ? (
                  <>
                    <Button variant="ghost" asChild>
                      <a href={`/api/v2/exports/${completed.id}?download`}>Download again</a>
                    </Button>
                    <Button onClick={close}>Done</Button>
                  </>
                ) : (
                  <>
                    {pending && !busy ? (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setError(null);
                          setPending(null);
                        }}
                      >
                        Discard pending upload
                      </Button>
                    ) : (
                      <Button variant="ghost" disabled={busy} onClick={close}>
                        Cancel
                      </Button>
                    )}
                    {!file && pdf.error ? (
                      <RetryPdf pdf={pdf} edit={edit} />
                    ) : (
                      <Button disabled={busy || !file} onClick={() => void exportPdf()}>
                        <Download />
                        {busy ? "Saving…" : pending ? "Retry PDF upload" : "Save and download"}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <Tabs
              defaultValue={desktop ? "versions" : "files"}
              key={desktop ? "desktop" : "mobile"}
            >
              {desktop && (
                <>
                  <TabsList aria-label="History">
                    <TabsTrigger value="versions">Versions</TabsTrigger>
                    <TabsTrigger value="files">Saved PDFs</TabsTrigger>
                  </TabsList>
                  <TabsContent value="versions">
                    <form
                      className="my-3 flex gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveVersion();
                      }}
                    >
                      <input
                        maxLength={240}
                        aria-label="Version name"
                        className={inputClass}
                        placeholder="Version name"
                        value={name}
                        disabled={busy || !!pendingVersion}
                        onChange={(event) => setName(event.target.value)}
                      />
                      <Button variant="outline" disabled={busy}>
                        <History />
                        {pendingVersion ? "Retry version" : "Save version"}
                      </Button>
                    </form>
                    {pendingVersion && !busy && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setPendingVersion(null);
                          setError(null);
                        }}
                      >
                        Start with current draft
                      </Button>
                    )}
                    {versions.isPending && <p role="status">Loading versions…</p>}
                    {versions.error && <p role="alert">{versions.error.message}</p>}
                    {versions.data?.map((row) => (
                      <article key={row.id} className="border-t py-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <h3 className="font-sans text-sm font-medium tracking-normal [overflow-wrap:anywhere]">
                              {row.name}
                            </h3>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {new Date(row.createdAt).toLocaleString()} · Revision{" "}
                              {row.draftRevision}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => setConfirmRestore(row.id)}
                          >
                            <Columns2 /> Compare
                          </Button>
                        </div>
                      </article>
                    ))}
                    {versions.data?.length === 0 && (
                      <p className="py-3 text-sm text-muted-foreground">No versions saved yet.</p>
                    )}
                  </TabsContent>
                </>
              )}
              <TabsContent value="files" className="divide-y">
                {exports.isPending && <p role="status">Loading PDFs…</p>}
                {exports.error && <p role="alert">{exports.error.message}</p>}
                {exports.data?.map((row) => (
                  <article
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {new Date(row.createdAt).toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.pages} {row.pages === 1 ? "page" : "pages"} ·{" "}
                        {Math.ceil(row.byteLength / 1024)} KB
                      </p>
                    </div>
                    {row.state === "Complete" ? (
                      <Button size="sm" variant="outline" asChild>
                        <a href={`/api/v2/exports/${row.id}?download`}>
                          <Download /> Download PDF
                        </a>
                      </Button>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Upload incomplete. Retry in the tab with the generated PDF.
                      </p>
                    )}
                  </article>
                ))}
                {exports.data?.length === 0 && (
                  <p className="py-3 text-sm text-muted-foreground">No PDFs saved yet.</p>
                )}
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function pdfFileName(name: string) {
  const base = name
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim()
    .replace(/\.pdf$/i, "");
  return `${base.slice(0, 140) || "Résumé"}.pdf`;
}
