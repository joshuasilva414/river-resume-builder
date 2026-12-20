import { applyTemplate, hasValue, parseResume } from "@river/domain/workspace";
import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "~/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import type { loadTemplate } from "~/components/workspace/queries";
import { FieldMapping } from "./field-mapping";
import { DocumentSample } from "./pdf/document-sample";
import { settingClass } from "./template-style";
import type { EditorController } from "./use-editor-controller";

export function TemplateReview({
  controller: c,
  record,
  back,
  close,
}: {
  controller: EditorController;
  record: Awaited<ReturnType<typeof loadTemplate>>;
  back: () => void;
  close: () => void;
}) {
  const template = useMemo(
    () => ({ id: record.id, revision: record.revision, document: record.data }),
    [record],
  );
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const next = useMemo(
    () => applyTemplate(c.resume, template, mapping),
    [c.resume, template, mapping],
  );
  const unused = next.unused.slice(c.resume.unused.length).filter(hasValue);
  const assigned = new Set(c.resume.sections.map((item) => mapping[item.id] ?? item.key));
  const apply = () => {
    try {
      parseResume(next);
    } catch {
      setError(
        "This layout exceeds the résumé’s size or nesting limits. Choose another template or simplify the layout.",
      );
      return;
    }
    const changed = c.updateResume(() => next);
    c.setSelection([]);
    c.setSuggestionTarget(null);
    close();
    c.notify(`Applied ${template.document.name}.`, changed, "Undo layout change");
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 text-2xl font-medium">
          Apply {template.document.name}
        </DialogTitle>
        <DialogDescription>
          Review the layout with your content. Changes stay in this preview until you apply them.
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 grid-cols-[1.12fr_1fr] gap-6">
        <DocumentSample resume={next} />
        <div className="min-h-0 overflow-y-auto px-1">
          <h3 className="text-xl font-medium">Section matches</h3>
          <div role="status" className="mt-2 mb-3 text-[13px] leading-5 text-muted-foreground">
            {unused.length ? (
              <details>
                <summary className="cursor-pointer font-medium text-foreground">
                  {unused.length} {unused.length === 1 ? "item moves" : "items move"} to Unused
                </summary>
                <p className="pt-2">
                  These values stay with the résumé and won’t appear in its PDF.
                </p>
                <ul className="list-disc pl-5">
                  {unused.map((item) => (
                    <li key={item.id}>{item.label}</li>
                  ))}
                </ul>
              </details>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-approved" /> All filled fields match.
              </span>
            )}
          </div>
          {c.resume.sections.map((section) => {
            const key = mapping[section.id] ?? section.key;
            const target = template.document.sections.find((item) => item.key === key);
            const definition = template.document.definitions.find(
              (item) => item.id === target?.definitionId,
            );
            return (
              <div key={section.id} className="space-y-1.5 border-t py-2.5">
                <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] items-center gap-2 text-[13px] font-medium">
                  <span className="break-words">{section.label}</span>
                  <select
                    aria-label={`Match section ${section.label}`}
                    className={`${settingClass} mt-0 font-normal`}
                    value={target?.key ?? ""}
                    onChange={(event) =>
                      setMapping({ ...mapping, [section.id]: event.target.value })
                    }
                  >
                    <option value="">Keep in Unused</option>
                    {template.document.sections.map((item) => (
                      <option
                        key={item.id}
                        value={item.key}
                        disabled={item.key !== key && assigned.has(item.key)}
                      >
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                {section.kind === "group" && definition && section.children.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                      Adjust field matches
                    </summary>
                    <FieldMapping
                      nodes={section.children}
                      definition={definition}
                      template={template.document}
                      mapping={mapping}
                      onChange={setMapping}
                    />
                  </details>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <DialogFooter>
        {error && (
          <p role="alert" className="mr-auto text-[13px] text-destructive">
            {error}
          </p>
        )}
        <Button variant="ghost" onClick={back}>
          Back
        </Button>
        <Button onClick={apply}>Apply layout changes</Button>
      </DialogFooter>
    </>
  );
}
