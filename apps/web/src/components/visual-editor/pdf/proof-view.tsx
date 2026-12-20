import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Link2,
  LoaderCircle,
  Minus,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import type { PdfView } from "./extract";
import { PageImage } from "./page-image";
import { RetryPdf } from "./retry-pdf";
import { type PdfSelection, pdfSelectionIndex, printedField } from "./selection";
import { SelectionAction } from "./selection-action";
import { usePageSpace } from "./use-page-space";
import type { usePdf } from "./use-pdf";
import "./proof.css";

type Pdf = ReturnType<typeof usePdf>;
const levels = [50, 75, 90, 100, 110, 125, 150, 175, 200];
const gap = 24;

function Verification({ pdf, onEdit }: { pdf: Pdf; onEdit?: (selection: PdfSelection) => void }) {
  const warnings = [...new Set(pdf.result?.warnings)];
  if (!pdf.fresh)
    return (
      <div
        className="flex items-center justify-center gap-2 text-[13px]"
        role={pdf.error ? "alert" : "status"}
      >
        {pdf.error ? (
          <TriangleAlert className="size-4 shrink-0 text-destructive" />
        ) : (
          <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" />
        )}
        <span>
          {pdf.error ?? "Rendering and checking the PDF…"}
          {pdf.result && " Showing the previous PDF."}
        </span>
        {pdf.error && <RetryPdf pdf={pdf} edit={onEdit} />}
      </div>
    );
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span role="status" className="inline-flex items-center gap-1.5">
        <Check className="size-4 text-approved" /> Text verified
      </span>
      {warnings.length > 0 && (
        <Popover.Root>
          <Popover.Trigger asChild>
            <Button variant="ghost" size="sm">
              <TriangleAlert className="text-amber-600" /> Review ({warnings.length})
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="start"
              collisionPadding={14}
              sideOffset={10}
              aria-label="PDF warnings"
              className="editor-popover w-80 space-y-3 p-5"
            >
              <h2 className="font-serif text-xl">Before you export</h2>
              <ul className="list-disc space-y-1 pl-4 text-[13px] leading-5">
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">You can still export this PDF.</p>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}

function PdfLinks({ view }: { view: PdfView }) {
  const destinations = useMemo(() => {
    // A wrapped link can create several hit regions for one address.
    const links = new Map<string, Set<number>>();
    view.links.forEach((page, index) => {
      for (const { href } of page) {
        const numbers = links.get(href) ?? new Set<number>();
        numbers.add(index + 1);
        links.set(href, numbers);
      }
    });
    return Array.from(links);
  }, [view]);
  if (!destinations.length) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="sm" aria-label="Review PDF links" title="Review PDF links">
          <Link2 /> Links ({destinations.length})
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          collisionPadding={14}
          sideOffset={10}
          aria-label="PDF links"
          onOpenAutoFocus={(event) => {
            const first = event.target instanceof HTMLElement && event.target.querySelector("a");
            if (!first) return;
            event.preventDefault();
            first.focus({ preventScroll: true });
          }}
          className="editor-popover w-[380px] space-y-3 p-4"
        >
          <h2 className="px-2 text-xl font-medium">Links in this PDF</h2>
          <ul className="max-h-[45dvh] divide-y overflow-y-auto">
            {destinations.map(([href, pages]) => (
              <li key={href} className="py-1">
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-md p-2 hover:bg-muted focus-visible:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="grid min-w-0 flex-1 gap-1 text-[13px] text-primary [overflow-wrap:anywhere]">
                    {href}
                    <span className="text-xs text-muted-foreground">
                      {pages.size === 1 ? "Page" : "Pages"} {Array.from(pages).join(", ")}
                    </span>
                  </span>
                  <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                </a>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function useReadingPosition() {
  const [zoom, setZoom] = useState("page");
  const [page, setPage] = useState(1);
  const center = useRef({ x: 0.5, y: 0 });
  return { zoom, setZoom, page, setPage, center };
}

function Pages({
  view,
  pdf,
  position,
  onEdit,
  fieldId,
}: {
  fieldId?: string;
  onEdit?: (selection: PdfSelection) => void;
  view: PdfView;
  pdf: Pdf;
  position: ReturnType<typeof useReadingPosition>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLElement>(null);
  const size = usePageSpace(stage);
  const source = onEdit && pdf.fresh ? pdf.result?.input : undefined;
  const index = useMemo(
    () => (source ? pdfSelectionIndex(source, view.textByPage) : null),
    [source, view],
  );
  const field = useMemo(() => printedField(index, fieldId), [index, fieldId]);
  const opened = useRef(false);
  const { zoom, setZoom, setPage, center } = position;
  const page = Math.min(position.page, view.document.numPages);
  const count = view.document.numPages;
  const pages = Array.from({ length: count }, (_, index) => index + 1);
  const available = size.width - 2 * gap;
  const width = Math.floor(
    zoom === "page"
      ? Math.min(available, ((size.height - 2 * gap) * view.width) / view.height)
      : zoom === "fit"
        ? available
        : (((view.width * 4) / 3) * Number(zoom)) / 100,
  );
  const height = (width * view.height) / view.width;
  const step = height + gap;
  const percent = Math.round((width / ((view.width * 4) / 3)) * 100);
  const smaller = levels.findLast((level) => level < percent);
  const larger = levels.find((level) => level > percent);
  const jump = (target: number) => {
    const number = Math.max(1, Math.min(target, count));
    center.current.y = 0;
    stage.current?.scrollTo({ top: (number - 1) * step });
    setPage(number);
  };
  const align = useEffectEvent(() => {
    const element = stage.current;
    if (!element || width <= 0) return;
    if (!opened.current && field) {
      opened.current = true;
      jump(field.page);
      return;
    }
    const { x, y } = center.current;
    const pageTop = (page - 1) * step;
    element.scrollTo({
      left: gap + x * width - element.clientWidth / 2,
      top: pageTop + (y && zoom !== "page" ? gap + y * height - element.clientHeight / 2 : 0),
    });
  });
  // Keep the current page in view when its dimensions change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Only realign after scaling, not on every scroll event.
  useLayoutEffect(() => {
    align();
  }, [width]);
  const navigate = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey ||
      !(event.target instanceof Element) ||
      event.target.closest('select, input, textarea, [role="dialog"]')
    )
      return;
    switch (event.key) {
      case "PageDown":
      case "ArrowRight":
        jump(page + 1);
        break;
      case "PageUp":
      case "ArrowLeft":
        jump(page - 1);
        break;
      case "Home":
        jump(1);
        break;
      case "End":
        jump(count);
        break;
      default:
        return;
    }
    event.preventDefault();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => navigate(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  useEffect(() => {
    thumbs.current?.children.item(page - 1)?.scrollIntoView({ block: "nearest" });
  }, [page]);
  return (
    <>
      {!pdf.fresh && (
        <div className="border-b bg-background px-4 py-2">
          <Verification pdf={pdf} onEdit={onEdit} />
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {count > 1 && (
          <nav aria-label="PDF pages" className="proof-thumbnails" ref={thumbs}>
            {pages.map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`Go to PDF page ${n}`}
                aria-current={page === n ? "page" : undefined}
                onClick={() => jump(n)}
              >
                <PageImage view={view} number={n} width={112} thumbnail />
                <span>{n}</span>
              </button>
            ))}
          </nav>
        )}
        <div
          className="proof-scroll"
          ref={stage}
          onScroll={(event) => {
            const { scrollTop, scrollLeft, clientHeight, clientWidth } = event.currentTarget;
            const nearest = 1 + Math.floor((scrollTop + Math.min(step, clientHeight) / 2) / step);
            const current = Math.max(1, Math.min(count, nearest));
            const top = scrollTop - (current - 1) * step;
            center.current = {
              x: width < clientWidth ? 0.5 : (scrollLeft + clientWidth / 2 - gap) / width,
              y: Math.abs(top) < 2 || zoom === "page" ? 0 : (top + clientHeight / 2 - gap) / height,
            };
            setPage(current);
          }}
        >
          {width > 0 && (
            <div
              className="grid w-max min-w-full justify-items-center"
              style={{ gap, padding: gap }}
            >
              {pages.map((n) => (
                <PageImage
                  key={n}
                  view={view}
                  number={n}
                  width={width}
                  field={field?.page === n ? field : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      {onEdit && index && <SelectionAction stage={stage} index={index} edit={onEdit} />}
      <footer className="proof-footer">
        <div className="flex items-center gap-4">
          {pdf.fresh && <Verification pdf={pdf} />}
          {pdf.fresh && <PdfLinks view={view} />}
          {pdf.fresh && onEdit && !pdf.result?.warnings.length && (
            <span className="text-xs text-muted-foreground">Select text to edit</span>
          )}
        </div>
        <fieldset className="flex items-center gap-1.5" aria-label="PDF controls">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Previous PDF page"
            title="Previous page (←)"
            disabled={page <= 1}
            onClick={() => jump(page - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="text-xs font-medium tabular-nums" aria-live="polite">
            Page {page} of {count}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next PDF page"
            title="Next page (→)"
            disabled={page >= count}
            onClick={() => jump(page + 1)}
          >
            <ChevronRight />
          </Button>
        </fieldset>
        <div className="flex items-center justify-end gap-1.5">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Zoom out of PDF"
            title="Zoom out"
            disabled={!smaller}
            onClick={() => smaller && setZoom(String(smaller))}
          >
            <Minus />
          </Button>
          <select
            aria-label="PDF zoom"
            className="h-8 cursor-pointer rounded bg-transparent px-1 text-xs font-medium tabular-nums hover:bg-muted"
            value={zoom}
            onChange={(event) => setZoom(event.target.value)}
          >
            <option value="page">Fit page</option>
            <option value="fit">Fit width</option>
            {levels.map((level) => (
              <option value={level} key={level}>
                {level}%
              </option>
            ))}
          </select>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Zoom in on PDF"
            title="Zoom in"
            disabled={!larger}
            onClick={() => larger && setZoom(String(larger))}
          >
            <Plus />
          </Button>
        </div>
      </footer>
    </>
  );
}

export function ProofView({
  pdf,
  open,
  fieldId,
  onEdit,
}: {
  pdf: Pdf;
  open: boolean;
  fieldId?: string;
  onEdit?: (selection: PdfSelection) => void;
}) {
  const position = useReadingPosition();
  if (!open) return null;
  return (
    <main className="editor-proof">
      {pdf.result?.view ? (
        <Pages
          onEdit={onEdit}
          fieldId={fieldId}
          view={pdf.result.view}
          pdf={pdf}
          position={position}
          key={pdf.result.url}
        />
      ) : (
        <div className="mx-auto my-auto max-w-xl p-6 text-muted-foreground">
          <Verification pdf={pdf} onEdit={onEdit} />
        </div>
      )}
    </main>
  );
}
