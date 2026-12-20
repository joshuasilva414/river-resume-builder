import type { RenderTask, TextLayer } from "pdfjs-dist";
import { memo, useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import type { PdfView } from "./extract";
import { type PrintedField, printedRange } from "./selection";

function revealPrintedField(layer: HTMLElement, field: PrintedField) {
  const range = printedRange(layer, field);
  const scroll = layer.closest(".proof-scroll");
  if (!range || !scroll) return;
  const bounds = scroll.getBoundingClientRect();
  const text = range.getBoundingClientRect();
  if (text.top < bounds.top || text.bottom > bounds.bottom)
    scroll.scrollTop += text.top - bounds.top - Math.max(24, (bounds.height - text.height) / 2);
  if (text.left < bounds.left || text.right > bounds.right)
    scroll.scrollLeft += text.left - bounds.left - Math.max(24, (bounds.width - text.width) / 2);
  if (typeof Highlight === "undefined" || !CSS.highlights) return;
  const marker = new Highlight(range);
  const clear = () => {
    if (CSS.highlights.get("river-field") === marker) CSS.highlights.delete("river-field");
  };
  CSS.highlights.set("river-field", marker);
  const timeout = window.setTimeout(clear, 2200);
  return () => {
    window.clearTimeout(timeout);
    clear();
  };
}

/** The paper reserves its exact size even when a distant page has no raster in memory. */
export const PageImage = memo(function PageImage({
  view,
  number,
  width,
  field,
  thumbnail = false,
}: {
  view: PdfView;
  number: number;
  width: number;
  field?: PrintedField;
  thumbnail?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const revealed = useRef(false);
  const [near, setNear] = useState(number === 1);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const scale = width / view.width;
  const height = view.height * scale;
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setNear(entry.isIntersecting);
      },
      {
        root: element.closest(".proof-scroll, .proof-thumbnails, [data-page-scroll]"),
        rootMargin: "300px",
      },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry a page without regenerating the document.
  useEffect(() => {
    const target = canvas.current;
    if (!near || !target) {
      setReady(false);
      return;
    }
    let cancelled = false;
    let task: RenderTask | undefined;
    let layer: TextLayer | undefined;
    let clearHighlight: (() => void) | undefined;
    const render = async () => {
      setFailed(false);
      const page = await view.document.getPage(number);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      // Cap high-DPI zoom memory per page, including on very wide screens.
      const density = Math.min(
        window.devicePixelRatio || 1,
        2,
        Math.sqrt(8_000_000 / (viewport.width * viewport.height)),
      );
      const raster = page.getViewport({ scale: scale * density });
      const buffer = document.createElement("canvas");
      buffer.width = Math.ceil(raster.width);
      buffer.height = Math.ceil(raster.height);
      task = page.render({ canvas: buffer, viewport: raster });
      await task.promise;
      if (cancelled) return;
      target.width = buffer.width;
      target.height = buffer.height;
      const context = target.getContext("2d");
      if (!context) throw Error("Canvas unavailable");
      context.drawImage(buffer, 0, 0);
      setReady(true);
      if (thumbnail || !text.current) return;
      const [{ TextLayer }, content] = await Promise.all([
        import("pdfjs-dist"),
        page.getTextContent(),
      ]);
      if (cancelled || !text.current) return;
      text.current.style.setProperty("--total-scale-factor", String(scale));
      layer = new TextLayer({ container: text.current, textContentSource: content, viewport });
      await layer.render();
      if (!cancelled && field && !revealed.current && text.current) {
        revealed.current = true;
        clearHighlight = revealPrintedField(text.current, field);
      }
    };
    void render().catch(() => {
      if (!cancelled) setFailed(true);
    });
    const container = text.current;
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
      clearHighlight?.();
      container?.replaceChildren();
    };
  }, [near, number, scale, thumbnail, view, attempt, field]);
  return (
    <div
      className="proof-sheet"
      ref={frame}
      style={{ width, height }}
      aria-busy={near && !ready && !failed}
    >
      {near && (
        <canvas
          ref={canvas}
          className="block size-full"
          hidden={!ready}
          aria-label={thumbnail ? undefined : `Resume PDF, page ${number}`}
          aria-hidden={thumbnail || undefined}
        />
      )}
      {thumbnail && failed && (
        <span className="absolute inset-0 grid place-items-center text-xs text-slate-600">
          Preview unavailable
        </span>
      )}
      {!thumbnail && near && (
        <>
          <div ref={text} className="proof-text" data-page-number={number} />
          {ready &&
            view.links[number - 1]?.map(({ href, bounds }) => (
              <a
                key={`${href}-${bounds.left}-${bounds.top}`}
                href={href}
                target="_blank"
                rel="noreferrer"
                title={href}
                className="proof-link"
                style={bounds}
              >
                <span className="sr-only">{href}</span>
              </a>
            ))}
          {failed && (
            <div
              role="alert"
              className="absolute inset-x-0 top-2 flex items-center justify-center gap-2 bg-background p-3 text-sm text-foreground"
            >
              {ready ? "Text selection is unavailable." : "This page couldn’t be displayed."}
              <Button variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>
                Retry page
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
});
