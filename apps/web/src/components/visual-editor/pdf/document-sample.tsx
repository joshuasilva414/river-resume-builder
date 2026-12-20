import type { Resume } from "@river/domain/workspace";
import { LoaderCircle, ZoomIn, ZoomOut } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { PageImage } from "./page-image";
import { usePageSpace } from "./use-page-space";
import { usePdf } from "./use-pdf";

export function DocumentSample({ resume }: { resume: Resume }) {
  const pdf = usePdf(resume, "interactive");
  const view = pdf.result?.view;
  const box = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  const size = usePageSpace(box);
  return (
    <div className="relative min-h-0">
      <section
        ref={box}
        className="h-full overflow-auto rounded-lg border bg-muted p-4"
        aria-label="Layout preview"
      >
        {!pdf.fresh && (
          <div
            className="absolute bottom-2 left-2 z-10 flex max-w-[90%] items-center gap-2 rounded-md border bg-background px-2 py-1 text-xs text-muted-foreground shadow-xs"
            role="status"
          >
            {pdf.error ? (
              "PDF preview unavailable. You can still review the content."
            ) : (
              <>
                <LoaderCircle className="size-4 motion-safe:animate-spin" />
                Updating preview…
              </>
            )}
          </div>
        )}
        {view && size.width > 0 && !pdf.error && (
          <div className="grid justify-items-center gap-4" aria-hidden="true">
            {Array.from({ length: view.document.numPages }, (_, i) => i + 1).map((number) => (
              <PageImage
                key={`${pdf.result?.url}-${number}`}
                view={view}
                number={number}
                width={Math.floor(
                  wide
                    ? size.width - 38
                    : Math.min(
                        size.width - 38,
                        Math.max(200, ((size.height - 38) * view.width) / view.height),
                      ),
                )}
                thumbnail
              />
            ))}
          </div>
        )}
      </section>
      {pdf.fresh && pdf.result && (
        <span className="absolute bottom-2 left-2 rounded-md border bg-background px-2 py-1 text-xs font-medium text-muted-foreground shadow-xs">
          {pdf.result.pages} {pdf.result.pages === 1 ? "page" : "pages"}
        </span>
      )}
      {view && !pdf.error && (
        <Button
          className="absolute top-2 right-2 bg-background"
          variant="outline"
          size="icon-sm"
          title={wide ? "Fit page" : "Fit width"}
          aria-label={wide ? "Fit page" : "Fit width"}
          onClick={() => setWide(!wide)}
        >
          {wide ? <ZoomOut /> : <ZoomIn />}
        </Button>
      )}
    </div>
  );
}
