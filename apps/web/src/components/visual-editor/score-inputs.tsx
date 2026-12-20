import { scoringPreflight } from "@river/domain";
import { Check, CircleAlert, ExternalLink } from "lucide-react";
import { RetryPdf } from "./pdf/retry-pdf";
import type { PdfSelection } from "./pdf/selection";
import type { usePdf } from "./pdf/use-pdf";

/** Apply the provider's limits to the same verified text River would submit. */
export function checkScoreInputs(pdf: ReturnType<typeof usePdf>) {
  const file = pdf.fresh ? pdf.result : null;
  const job = file?.input.job;
  return { pdf, job, check: file ? scoringPreflight(file.text, job?.description ?? "") : null };
}

export function ScoreInputs({
  sample: { pdf, job, check },
  name,
  edit,
}: {
  sample: ReturnType<typeof checkScoreInputs>;
  name?: string;
  edit?: (selection: PdfSelection) => void;
}) {
  return (
    <div role="status" className="space-y-2 text-[13px]">
      {name && <p className="font-semibold">{name}</p>}
      {pdf.error ? (
        <>
          <p className="text-destructive">{pdf.error}</p>
          <RetryPdf pdf={pdf} edit={edit} />
        </>
      ) : check ? (
        check.inputs.map(({ field, label, characters, limit, issue }) => {
          const excess = characters - limit;
          const posting = field === "jobDescription";
          if (posting && !name && !job) return null;
          return (
            <div key={field} className="space-y-1">
              <p className="flex items-center gap-2">
                {issue ? (
                  <CircleAlert className="size-4 text-destructive" />
                ) : (
                  <Check className="size-4 text-approved" />
                )}
                {label}
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  {characters.toLocaleString()} / {limit.toLocaleString()} characters
                </span>
              </p>
              {issue && (
                <p className="pl-6 text-xs leading-5 text-destructive">
                  {excess > 0
                    ? `Shorten by ${excess.toLocaleString()} ${excess === 1 ? "character" : "characters"} to score the full text.`
                    : `Add ${posting ? "a job description" : "résumé text"} to request a score.`}
                  {posting && !name && job && (
                    <>
                      {" "}
                      <a
                        className="inline-flex items-center gap-1 underline underline-offset-2"
                        href={`/jobs/${encodeURIComponent(job.id)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Edit the job <ExternalLink className="size-3" />
                      </a>
                      , then select Job target and Refresh from job.
                    </>
                  )}
                </p>
              )}
            </div>
          );
        })
      ) : (
        <p className="text-muted-foreground">Checking PDF text…</p>
      )}
    </div>
  );
}
