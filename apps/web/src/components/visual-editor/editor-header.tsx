import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CloudAlert,
  Download,
  Eye,
  History,
  ListChecks,
  LoaderCircle,
  PencilLine,
  Redo2,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { WorkspaceMenu, type WorkspaceUser } from "~/components/workspace-shell";
import { openDialog } from "./editor-keys";
import type { EditorPayload } from "./use-draft";
import type { EditorController } from "./use-editor-controller";

export function rename(payload: EditorPayload, name: string): EditorPayload {
  return payload.kind === "resume"
    ? { kind: "resume", data: { ...payload.data, name } }
    : { kind: "template", data: { ...payload.data, name } };
}

function DocumentName({ draft }: { draft: EditorController["draft"] }) {
  // Keep a blank input local until the next non-empty name can be autosaved.
  const [cleared, setCleared] = useState(false);
  const name = draft.payload.data.name;
  return (
    <input
      aria-label="Document name"
      maxLength={240}
      title={name}
      placeholder={name}
      className="hidden w-full truncate rounded border-0 bg-transparent px-1 text-[15px] font-semibold tracking-[-0.015em] outline-none hover:bg-muted focus:bg-muted focus:ring-2 focus:ring-primary lg:block"
      value={cleared ? "" : name}
      onBlur={() => setCleared(false)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
      onChange={(event) => {
        const value = event.currentTarget.value;
        setCleared(!value.trim());
        if (value.trim()) draft.change((payload) => rename(payload, value), "name");
      }}
    />
  );
}

function SaveStatus({ draft }: { draft: EditorController["draft"] }) {
  const label = {
    loading: "Loading draft…",
    saved: "Saved",
    saving: "Saving…",
    unsaved: "Unsaved changes",
    conflict: "Save conflict",
  }[draft.status];
  return (
    <span
      role="status"
      className="mt-0.5 flex items-center gap-1.5 px-1 text-xs text-muted-foreground max-lg:hidden"
    >
      {draft.status === "saved" ? (
        <Check className="size-3.5 text-approved" />
      ) : draft.status === "saving" || draft.status === "loading" ? (
        <LoaderCircle className="size-3.5 motion-safe:animate-spin" />
      ) : (
        <CloudAlert className="size-3.5" />
      )}
      {label}
      {draft.status === "saved" && (
        <span className="hidden xl:inline">· Revision {draft.revision}</span>
      )}
    </span>
  );
}

export function EditorHeader({
  user,
  controller: c,
  preview,
  onPreview,
  onVersions,
  onExport,
  onScore,
  creating,
  onCreate,
}: {
  user: WorkspaceUser;
  controller: EditorController;
  preview: boolean;
  onPreview: (preview: boolean) => void;
  onVersions: () => void;
  onExport: () => void;
  onScore: () => void;
  creating: boolean;
  onCreate: () => void;
}) {
  const isResume = c.mode === "resume";
  return (
    <header className="editor-header">
      <h1 className="sr-only">
        {isResume ? "Résumé" : "Template"} · {c.draft.payload.data.name}
      </h1>
      <div className="flex min-w-0 items-center gap-1">
        <WorkspaceMenu user={user} beforeSignOut={c.draft.flush} />
        <span className="mx-2 h-7 w-px shrink-0 bg-border max-sm:hidden" />
        <Button asChild size="icon-sm" variant="ghost">
          <Link
            to={isResume ? "/resumes" : "/templates"}
            aria-label="Back to saved documents"
            title={isResume ? "All résumés" : "All templates"}
          >
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <DocumentName draft={c.draft} />
          <p className="truncate font-semibold lg:hidden">{c.draft.payload.data.name}</p>
          <SaveStatus draft={c.draft} />
        </div>
      </div>
      <div className="editor-modes hidden lg:flex">
        <button type="button" aria-pressed={!preview} onClick={() => onPreview(false)}>
          <PencilLine /> {isResume ? "Edit" : "Design"}
        </button>
        <button type="button" aria-pressed={preview} onClick={() => onPreview(true)}>
          <Eye /> PDF preview
        </button>
      </div>
      <div className="flex items-center justify-end gap-1">
        <div className="hidden items-center lg:flex">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Undo"
            title="Undo (Ctrl or ⌘ Z)"
            disabled={!c.draft.canUndo}
            onClick={c.draft.undo}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Redo"
            title="Redo (Ctrl or ⌘ Shift Z)"
            disabled={!c.draft.canRedo}
            onClick={c.draft.redo}
          >
            <Redo2 />
          </Button>
          <span className="mx-2 h-5 w-px bg-border" />
          <Button
            size="sm"
            variant="ghost"
            aria-label="Scorecard"
            aria-haspopup="dialog"
            title="Scorecard"
            onClick={openDialog(onScore)}
          >
            <ListChecks />
            <span className="hidden xl:inline">Scorecard</span>
          </Button>
        </div>
        {isResume ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Versions and downloads"
              aria-haspopup="dialog"
              title="Versions and downloads"
              onClick={openDialog(onVersions)}
            >
              <History />
              <span className="hidden sm:inline lg:hidden xl:inline">Versions</span>
              <span className="sm:hidden">PDFs</span>
            </Button>
            <Button
              size="sm"
              aria-haspopup="dialog"
              className="ml-2 hidden h-9 px-4 lg:inline-flex"
              onClick={openDialog(onExport)}
            >
              <Download /> Export PDF
            </Button>
          </>
        ) : (
          <Button
            className="ml-2 hidden h-9 lg:inline-flex"
            size="sm"
            disabled={creating}
            onClick={onCreate}
          >
            {creating ? "Creating…" : "Use template"}
          </Button>
        )}
      </div>
    </header>
  );
}
