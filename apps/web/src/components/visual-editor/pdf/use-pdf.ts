import { type Resume, validateRenderedText } from "@river/domain/workspace";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PdfView } from "./extract";
import type { RenderRequest, RenderResponse } from "./render.worker";
import { firstPdfMismatch, type PdfSelection } from "./selection";
export type GeneratedPdf = {
  blob: Blob;
  url: string;
  text: string;
  pages: number;
  input: Resume;
  inputKey: string;
  renderer: string;
  fonts: string;
  warnings: string[];
  view?: PdfView;
};
export function usePdf(resume: Resume | null, mode: "background" | "interactive" = "background") {
  const [result, setResult] = useState<GeneratedPdf | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failedField, setFailedField] = useState<PdfSelection>();
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const workerRef = useRef<Worker | null>(null);
  const inputKey = useMemo(() => (resume ? JSON.stringify(resume) : null), [resume]);
  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry an unchanged input after a render failure.
  useEffect(() => {
    setError(null);
    setFailedField(undefined);
    if (!inputKey || inputKey === result?.inputKey) {
      setPending(false);
      return;
    }
    setPending(true);
    // A newer request can supersede both the worker render and the async text check.
    let cancelled = false;
    const timeout = setTimeout(
      () => {
        const id = crypto.randomUUID();
        const input: Resume = JSON.parse(inputKey);
        workerRef.current ??= new Worker(new URL("./render.worker.tsx", import.meta.url), {
          type: "module",
        });
        const worker = workerRef.current;
        worker.onerror = () => {
          worker.terminate();
          workerRef.current = null;
          if (cancelled) return;
          setError("PDF rendering stopped. Reopen the preview to try again.");
          setPending(false);
        };
        worker.onmessage = async ({ data }: MessageEvent<RenderResponse>) => {
          if (cancelled || data.id !== id) return;
          try {
            if (!data.ok) throw Error(data.error);
            const { openPdf } = await import("./extract");
            if (cancelled) return;
            const extracted = await openPdf(data.bytes, mode === "interactive");
            const matches =
              !cancelled && validateRenderedText(data.expectedText, extracted.text).ok;
            if (!matches || mode === "background")
              await extracted.view.document.loadingTask.destroy();
            if (cancelled) return;
            if (!matches) {
              const field = firstPdfMismatch(input, extracted.text);
              setFailedField(field);
              throw Error(
                field
                  ? `Export paused. The PDF couldn’t reproduce text in ${field.label}. Check for unsupported characters or a line that’s too wide.`
                  : "PDF text differs from the document. Export is paused to prevent losing text.",
              );
            }
            const blob = new Blob([data.bytes], { type: "application/pdf" });
            setResult({
              blob,
              url: URL.createObjectURL(blob),
              text: extracted.text,
              pages: extracted.pages,
              view: mode === "interactive" ? extracted.view : undefined,
              input,
              inputKey,
              renderer: data.renderer,
              fonts: data.fonts,
              warnings: data.warnings,
            });
          } catch (error) {
            if (!cancelled)
              setError(
                error instanceof Error ? error.message : "Unable to read the generated PDF.",
              );
          } finally {
            if (!cancelled) setPending(false);
          }
        };
        worker.postMessage({ id, resume: input } satisfies RenderRequest);
      },
      mode === "interactive" ? 0 : 350,
    );
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [inputKey, result?.inputKey, mode, attempt]);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
      void result?.view?.document.loadingTask.destroy();
    },
    [result],
  );
  return {
    result,
    pending,
    error,
    failedField,
    retry: () => setAttempt((attempt) => attempt + 1),
    fresh: !!result && result.inputKey === inputKey && !pending && !error,
  };
}

/** The first page check is explicit. Subsequent edits wait for a pause before serializing the document. */
export function useEditorPdf(resume: Resume, desktop: boolean, immediate: boolean) {
  const [tracked, setTracked] = useState<Resume | null>(null);
  useEffect(() => {
    if (!tracked || !desktop || tracked === resume) return;
    const timer = setTimeout(() => setTracked(resume), 850);
    return () => clearTimeout(timer);
  }, [tracked, desktop, resume]);
  const pdf = usePdf(desktop && (immediate || tracked === resume) ? resume : null, "interactive");
  return {
    pdf,
    tracking: !!tracked,
    track: (active: boolean) => setTracked(active ? resume : null),
  };
}
