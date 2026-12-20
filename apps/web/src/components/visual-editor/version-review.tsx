import { canonicalJson } from "@river/domain";
import {
  type ContentNode,
  populated,
  type Resume,
  type RichText,
  resolveDocument,
  valueSpans,
} from "@river/domain/workspace";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { getWorkspaceRecord } from "~/server/workspace";
import { entryTitle } from "./content-labels";
import { ReadingBlock } from "./document-reader";

type Field = { label: string; spans: RichText };

function fieldsById(resume: Resume) {
  const fields = new Map<string, Field>();
  function visit(node: ContentNode, context?: string) {
    if (node.kind === "group") {
      const label = context ? entryTitle(node) : node.label;
      for (const child of node.children) visit(child, label);
    } else if (populated(node.value)) {
      fields.set(node.id, {
        label: [context, node.label].filter(Boolean).join(" · "),
        spans: valueSpans(node.value),
      });
    }
  }
  for (const section of resume.sections) visit(section);
  return fields;
}

// Field identities survive reordering. Repeated bullets with the same text are still distinct.
function fieldChanges(current: Resume, saved: Resume) {
  const left = fieldsById(current);
  const right = fieldsById(saved);
  const ids = new Set([...left.keys(), ...right.keys()]);
  return [...ids].flatMap((id) => {
    const before = left.get(id);
    const after = right.get(id);
    if (before && after && canonicalJson(before.spans) === canonicalJson(after.spans)) return [];
    return [{ id, label: after?.label ?? before?.label, before, after }];
  });
}

function FieldText({ field }: { field?: Field }) {
  if (!field) return <span className="italic text-muted-foreground">Empty</span>;
  return field.spans.map((span, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: Spans are immutable within this comparison.
    <span key={index} className={span.bold ? "font-bold" : undefined}>
      {span.italic ? <em>{span.text}</em> : span.text}
      {span.href && span.href !== span.text && (
        <small className="text-muted-foreground"> ({span.href})</small>
      )}
    </span>
  ));
}

function Overview({ resume, title }: { resume: Resume; title: string }) {
  return (
    <div className="min-w-0 space-y-1 px-4 py-3">
      <h3 className="text-sm font-semibold font-sans tracking-normal">{title}</h3>
      <p className="truncate text-sm" title={resume.name}>
        {resume.name}
      </p>
      <p className="text-xs text-muted-foreground">
        {resume.template.document.name} · v{resume.template.revision} ·{" "}
        {resume.job?.title || "No job target"}
        {resume.unused.length > 0 && ` · ${resume.unused.length} unused`}
      </p>
    </div>
  );
}

export function ResumeComparison({ current, saved }: { current: Resume; saved: Resume }) {
  const [showAll, setShowAll] = useState(false);
  const changes = fieldChanges(current, saved);
  const full = !changes.length || showAll;
  const highlights = new Set(changes.map((change) => change.id));
  return (
    <div className="flex min-h-0 flex-col rounded-lg border [overflow-wrap:anywhere]">
      <div className="grid grid-cols-2 divide-x border-b bg-muted/60">
        <Overview title="Current draft" resume={current} />
        <Overview title="Saved version" resume={saved} />
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain" key={String(full)}>
        {full ? (
          <div className="grid grid-cols-2 divide-x">
            {[current, saved].map((resume) => {
              const doc = resolveDocument(resume);
              return (
                <article
                  key={resume === current ? "draft" : "saved"}
                  className="min-w-0 space-y-6 p-4"
                >
                  {doc.children.map((section) => (
                    <ReadingBlock key={section.id} node={section} highlights={highlights} />
                  ))}
                  {!doc.children.length && (
                    <p className="text-sm text-muted-foreground">No printable content.</p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="divide-y">
            {changes.map(({ id, label, before, after }) => (
              <section key={id} className="py-3">
                <h4 className="px-4 pb-1.5 font-sans text-xs font-medium text-muted-foreground tracking-normal">
                  {label}
                </h4>
                <div className="grid grid-cols-2 divide-x whitespace-pre-wrap text-sm leading-relaxed">
                  <p className="px-4">
                    <FieldText field={before} />
                  </p>
                  <p className="px-4">
                    <FieldText field={after} />
                  </p>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
      {changes.length > 0 && (
        <div className="flex items-center justify-between border-t px-4 py-1 text-xs text-muted-foreground">
          <span>
            {changes.length} {changes.length === 1 ? "field differs" : "fields differ"}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show changed fields" : "Read both résumés"}
          </Button>
        </div>
      )}
    </div>
  );
}

export function VersionReview({
  resumeId,
  versionId,
  current,
  cancel,
  restore,
}: {
  resumeId: string;
  versionId: string;
  current: Resume;
  cancel: () => void;
  restore: (resume: Resume) => void;
}) {
  const version = useQuery({
    queryKey: ["workspace", "version", resumeId, versionId],
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async () => {
      const result = await getWorkspaceRecord({ data: { kind: "version", id: versionId } });
      if (!result.ok) throw Error(result.error.title);
      const record = result.value;
      if (record.kind !== "version" || record.data.resumeId !== resumeId)
        throw Error("This version belongs to a different résumé.");
      return record.data;
    },
  });
  const snapshot = version.data?.snapshot;
  const same = snapshot && canonicalJson(current) === canonicalJson(snapshot);
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 text-2xl font-medium [overflow-wrap:anywhere]">
          {version.data?.name || "Review version"}
        </DialogTitle>
        <DialogDescription>
          {same
            ? "This version already matches your draft."
            : "Restoring replaces the whole draft, including the template and job target. You can undo it in this tab."}
        </DialogDescription>
      </DialogHeader>
      {version.isPending && <p role="status">Loading version…</p>}
      {version.error && <p role="alert">{version.error.message}</p>}
      {snapshot && <ResumeComparison current={current} saved={snapshot} />}
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
        {version.error ? (
          <Button onClick={() => void version.refetch()}>Try again</Button>
        ) : (
          <Button disabled={!snapshot || same} onClick={() => snapshot && restore(snapshot)}>
            <RotateCcw /> Restore as draft
          </Button>
        )}
      </div>
    </>
  );
}
