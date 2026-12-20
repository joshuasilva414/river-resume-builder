import { useQuery } from "@tanstack/react-query";
import { BriefcaseBusiness, ChevronRight, ExternalLink, RefreshCw, Search } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { inputClass } from "~/components/workspace/value-input";
import { getWorkspaceJob, getWorkspaceJobs } from "~/server/workspace-analysis-functions";
import type { EditorController } from "./use-editor-controller";

export function JobPicker({
  controller: c,
  inDialog = false,
}: {
  controller: EditorController;
  inDialog?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const captured = c.resume.job;
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 180);
    return () => clearTimeout(timer);
  }, [search]);
  const jobs = useQuery({
    queryKey: ["workspace", "job-choices", query],
    enabled: open,
    queryFn: async () => {
      const result = await getWorkspaceJobs({ data: query });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
  const choose = async (id: string) => {
    setError(null);
    setLoading(true);
    try {
      const result = await getWorkspaceJob({ data: id });
      if (!result.ok) throw Error(result.error.title);
      const job = result.value;
      if (job.description.length > 40000)
        throw Error("Shorten the job description to 40,000 characters before using it here.");
      c.updateResume((resume) => ({
        ...resume,
        job: {
          id: job.id,
          title: `${job.details.role} · ${job.details.company}`.slice(0, 240),
          description: job.description,
        },
      }));
      setOpen(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load the job.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (loading) return;
        setSearch("");
        setQuery("");
        setError(null);
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="editor-outline-option"
          aria-label="Job target"
          title={captured?.title ?? "Choose a job target"}
        >
          <BriefcaseBusiness />
          <span>
            <span>Job target</span>
            <span>{captured?.title ?? "Choose a job"}</span>
          </span>
          <ChevronRight />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={inDialog ? "bottom" : "right"}
          sideOffset={inDialog ? 6 : 12}
          align={inDialog ? "start" : "end"}
          collisionPadding={12}
          style={inDialog ? { zIndex: 55 } : undefined}
          className="editor-popover grid w-[360px] gap-4 p-5"
          aria-label="Job target"
        >
          {captured && (
            <section className="space-y-3 border-b pb-4">
              <h2 className="break-words text-xl font-medium">{captured.title}</h2>
              <details>
                <summary className="cursor-pointer text-[13px] font-medium text-primary">
                  Captured job description
                </summary>
                <p className="mt-2 max-h-52 overflow-y-auto whitespace-pre-wrap break-words pr-2 text-[13px] leading-5">
                  {captured.description}
                </p>
              </details>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loading}
                  onClick={() => void choose(captured.id)}
                >
                  <RefreshCw /> Refresh from job
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={loading}
                  onClick={() => {
                    c.updateResume((resume) => ({ ...resume, job: null }));
                    setOpen(false);
                  }}
                >
                  Unlink
                </Button>
              </div>
            </section>
          )}
          <label className="grid gap-2 text-sm font-semibold">
            {captured ? "Change job target" : "Choose a job target"}
            <span className="relative">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
              <input
                type="search"
                maxLength={200}
                aria-label="Find job target"
                className={`${inputClass} pl-9 font-normal`}
                placeholder="Search saved jobs…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </span>
          </label>
          {(error || jobs.error) && (
            <p role="alert" className="text-xs text-destructive">
              {error ?? jobs.error?.message}
            </p>
          )}
          <div className="max-h-56 overflow-y-auto">
            {loading || jobs.isPending || query !== search.trim() ? (
              <p role="status" className="text-xs text-muted-foreground">
                Loading…
              </p>
            ) : (
              <>
                {jobs.data
                  ?.filter((job) => job.id !== captured?.id)
                  .map((job) => (
                    <button
                      type="button"
                      key={job.id}
                      className="grid w-full gap-1 rounded-md px-2 py-2 text-left text-[13px] hover:bg-muted"
                      onClick={() => void choose(job.id)}
                    >
                      <span className="font-semibold">{job.details.role}</span>
                      <span className="text-xs text-muted-foreground">{job.details.company}</span>
                    </button>
                  ))}
                {jobs.data?.every((job) => job.id === captured?.id) && (
                  <p className="text-xs text-muted-foreground">
                    {query
                      ? "No other jobs match this search."
                      : captured
                        ? "No other saved jobs."
                        : "No saved jobs yet."}
                  </p>
                )}
              </>
            )}
          </div>
          <a
            href="/jobs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-xs font-medium text-primary hover:underline"
          >
            Manage job targets <ExternalLink className="size-3.5" />
          </a>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
