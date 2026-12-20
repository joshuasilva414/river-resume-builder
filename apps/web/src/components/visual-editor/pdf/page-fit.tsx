import { ArrowRight, FileText, LoaderCircle, TriangleAlert } from "lucide-react";
import { Popover } from "radix-ui";
import { useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { PageImage } from "./page-image";
import { RetryPdf } from "./retry-pdf";
import { type PdfSelection, pdfSelectionIndex } from "./selection";
import type { GeneratedPdf, usePdf } from "./use-pdf";

function PageList({ file, jump }: { file: GeneratedPdf; jump: (id: string) => void }) {
  const view = file.view;
  const index = useMemo(() => view && pdfSelectionIndex(file.input, view.textByPage), [file, view]);
  if (!view) return null;
  return (
    <div className="max-h-72 divide-y overflow-y-auto overscroll-contain" data-page-scroll>
      {view.textByPage.map((text, i) => {
        const start = index?.starts[i] ?? 0;
        const end = index?.starts[i + 1] ?? index?.stream.length ?? 0;
        const field = index?.fields.find((item) => item.end > start && item.start < end);
        const lines = view.lines[i] ?? 0;
        return (
          <Popover.Close
            // biome-ignore lint/suspicious/noArrayIndexKey: Page numbers are stable within the verified PDF.
            key={i}
            disabled={!field}
            className="group flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted disabled:pointer-events-none"
            onClick={() => {
              if (field) jump(field.id);
            }}
            aria-label={field ? `Go to first field on page ${i + 1}` : `Page ${i + 1}`}
          >
            <PageImage view={view} number={i + 1} width={46} thumbnail />
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block text-[13px] font-semibold">
                Page {i + 1}{" "}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {lines} {lines === 1 ? "line" : "lines"}
                </span>
              </span>
              <span className="line-clamp-2 text-xs leading-[1.55] text-muted-foreground [overflow-wrap:anywhere]">
                {text.trim().replace(/\s+/g, " ").slice(0, 140) || "No text"}
              </span>
            </span>
            {field && (
              <ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
            )}
          </Popover.Close>
        );
      })}
    </div>
  );
}

export function PageFit({
  pdf,
  active,
  track,
  jump,
  edit,
}: {
  pdf: ReturnType<typeof usePdf>;
  active: boolean;
  track: (on: boolean) => void;
  jump: (id: string) => void;
  edit: (selection: PdfSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const file = active && pdf.fresh ? pdf.result : null;
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && !active) track(true);
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="min-w-24 px-2 tabular-nums"
          title="Check the actual PDF page count"
          aria-label="Page fit"
        >
          {active && !file ? (
            pdf.error ? (
              <TriangleAlert className="text-amber-600" />
            ) : (
              <LoaderCircle className="motion-safe:animate-spin" />
            )
          ) : (
            <FileText />
          )}
          {file ? `${file.pages} ${file.pages === 1 ? "page" : "pages"}` : "Page fit"}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="center"
          side="top"
          collisionPadding={12}
          sideOffset={10}
          className="editor-popover w-80"
          aria-label="Page fit"
        >
          <div className="border-b px-4 py-3">
            <h2 className="text-xl font-medium">Page fit</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Based on your PDF. Select a page to jump to its first editable field.
            </p>
          </div>
          {file ? (
            <PageList key={file.url} file={file} jump={jump} />
          ) : pdf.error ? (
            <div className="space-y-2 p-4 text-[13px]">
              <p role="alert" className="text-destructive">
                {pdf.error}
              </p>
              <RetryPdf
                pdf={pdf}
                edit={(field) => {
                  setOpen(false);
                  edit(field);
                }}
              />
            </div>
          ) : (
            <p role="status" className="p-4 text-sm text-muted-foreground">
              Checking pages…
            </p>
          )}
          <div className="space-y-1 border-t px-4 py-3 text-xs">
            <p className="text-muted-foreground">Updates when you pause typing.</p>
            <Popover.Close
              className="py-1 font-medium text-primary hover:underline"
              onClick={() => track(false)}
            >
              Stop live page count
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
