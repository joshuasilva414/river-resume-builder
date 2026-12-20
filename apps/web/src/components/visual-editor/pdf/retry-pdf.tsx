import { Button } from "~/components/ui/button";
import type { PdfSelection } from "./selection";
import type { usePdf } from "./use-pdf";

export function RetryPdf({
  pdf,
  edit,
}: {
  pdf: ReturnType<typeof usePdf>;
  edit?: (selection: PdfSelection) => void;
}) {
  const field = pdf.failedField;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={pdf.retry}>
        Retry PDF
      </Button>
      {field && edit && (
        <Button size="sm" onClick={() => edit(field)}>
          <span className="max-w-40 truncate">Edit {field.label.toLowerCase()}</span>
        </Button>
      )}
    </div>
  );
}
