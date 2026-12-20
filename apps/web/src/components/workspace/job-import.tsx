import type { JobTargetInput } from "@river/domain/workspace";
import { Import, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "~/components/ui/dialog";
import { previewJobPosting } from "~/server/workspace-jobs";
import { inputClass } from "./value-input";

type Posting = Pick<JobTargetInput, "details" | "description">;

export function JobImport({
  url,
  hasDetails,
  importing,
  setImporting,
  onUrlChange,
  onImport,
}: {
  url: string;
  hasDetails: boolean;
  importing: boolean;
  setImporting: (busy: boolean) => void;
  onUrlChange: (url: string | null) => void;
  onImport: (posting: Posting) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const previousUrl = useRef(url);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<Posting>();
  const [message, setMessage] = useState<string>();

  function discard() {
    setPreview(undefined);
    if (previousUrl.current !== url) onUrlChange(previousUrl.current || null);
  }

  function apply(posting: Posting) {
    previousUrl.current = url;
    onImport(posting);
    setPreview(undefined);
    setMessage(
      posting.details.role && posting.details.company
        ? "Imported. Review the details below before saving."
        : "Imported the description. Complete the missing details before saving.",
    );
  }
  async function load() {
    if (importing || !url.trim() || !input.current?.reportValidity()) return;
    setImporting(true);
    setMessage(undefined);
    setError(undefined);
    try {
      const result = await previewJobPosting({ data: url });
      if (!result.ok) throw Error(result.error.title);
      if (hasDetails) setPreview(result.value);
      else apply(result.value);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Import failed. Paste the job description below.",
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-44 flex-1 text-sm">
          Posting URL (optional)
          <input
            ref={input}
            className={`${inputClass} mt-1`}
            type="url"
            autoComplete="off"
            maxLength={2048}
            placeholder="https://…"
            value={url}
            onFocus={() => {
              previousUrl.current = url;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (!preview) void load();
              }
            }}
            onChange={(event) => {
              setError(undefined);
              setMessage(undefined);
              setPreview(undefined);
              onUrlChange(event.target.value.trim() || null);
            }}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={!url.trim() || importing || !!preview}
          onClick={() => void load()}
        >
          {importing ? <LoaderCircle className="animate-spin" /> : <Import />}
          {importing ? "Importing…" : "Import from URL"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : preview ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) discard();
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogTitle>Replace job details?</DialogTitle>
            <DialogDescription>
              This replaces the posting link, role, company, location and description in your draft.
              Your selected facts will stay the same.
            </DialogDescription>
            <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
              <p className="font-medium">
                {[preview.details.role, preview.details.company, preview.details.location]
                  .filter(Boolean)
                  .join(" · ") || "Imported posting"}
              </p>
              <p className="max-h-[40dvh] overflow-y-auto whitespace-pre-wrap rounded border p-3">
                {preview.description}
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={discard}>
                Keep current details
              </Button>
              <Button type="button" onClick={() => apply(preview)}>
                Replace details
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : (
        <p role="status" className="text-xs text-muted-foreground">
          {importing
            ? "Reading the public posting…"
            : (message ??
              "Use a direct job link from Greenhouse, Lever, Ashby or another supported board. You can also enter details manually.")}
        </p>
      )}
    </div>
  );
}
