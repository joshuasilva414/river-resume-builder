import { emptyDefinition, newIdentity } from "@river/domain/workspace";
import { useMutation } from "@tanstack/react-query";
import { ChevronRight, ExternalLink, PanelsTopLeft, Plus } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { loadTemplate, useDocuments } from "~/components/workspace/queries";
import { TemplateReview } from "./template-review";
import { Measurement, settingClass } from "./template-style";
import type { EditorController } from "./use-editor-controller";

export function TemplateControls({ controller: c }: { controller: EditorController }) {
  if (c.mode === "template") return <PageSettings controller={c} />;
  return <TemplateChooser controller={c} />;
}

export function NewTemplateSection({
  controller: c,
  close,
}: {
  controller: EditorController;
  close: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="sm" className="mt-2 w-full justify-start text-primary">
          <Plus /> Add section
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          collisionPadding={12}
          sideOffset={12}
          className="editor-popover w-72 p-4"
          aria-label="New section"
        >
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const label = name.trim();
              if (!label) return;
              const definition = emptyDefinition(label);
              if (definition.layout.kind === "column")
                definition.layout.children.push({
                  kind: "literal",
                  id: newIdentity(),
                  text: label,
                  style: { fontFamily: "serif", fontSize: 15, borderBottom: true, padding: 3 },
                });
              const changed = c.updateTemplate((template) => ({
                ...template,
                definitions: [...template.definitions, definition],
                sections: [
                  ...template.sections,
                  {
                    id: newIdentity(),
                    key: `section-${newIdentity()}`,
                    label,
                    definitionId: definition.id,
                  },
                ],
              }));
              if (!changed) return;
              setOpen(false);
              setName("");
              close();
              c.revealLayout(definition.id, definition.layout.id);
              c.notify("Section added. Use Structure to add fields.");
            }}
          >
            <label className="block text-[13px] font-medium">
              Section name
              <input
                required
                maxLength={240}
                className={settingClass}
                placeholder="Publications"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <Button disabled={!name.trim()} type="submit" size="sm" className="w-full">
              Create section
            </Button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PageSettings({ controller: c }: { controller: EditorController }) {
  const { page } = c.resume.template.document;
  return (
    <div className="grid gap-3 p-1">
      <label className="text-xs">
        Page size
        <select
          className={settingClass}
          value={page.size}
          onChange={(event) =>
            c.updateTemplate((template) => ({
              ...template,
              page: { ...template.page, size: event.target.value === "A4" ? "A4" : "LETTER" },
            }))
          }
        >
          <option value="LETTER">US Letter</option>
          <option value="A4">A4</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Measurement
          label="Margins (pt)"
          value={page.margin}
          min={12}
          max={100}
          required
          onChange={(margin) =>
            margin !== undefined &&
            c.updateTemplate(
              (template) => ({
                ...template,
                page: { ...template.page, margin },
              }),
              "page:margin",
            )
          }
        />
        <label className="text-xs">
          Samples
          <select
            aria-label="Preview entries"
            className={settingClass}
            value={c.samples}
            onChange={(event) => c.setSamples(Number(event.target.value))}
          >
            {[1, 2, 3].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        The names and entries on this page are fictional.
      </p>
    </div>
  );
}

function TemplateChooser({ controller: c }: { controller: EditorController }) {
  const [open, setOpen] = useState(false);
  const templates = useDocuments("template", open);
  const layout = useMutation({ mutationFn: loadTemplate });
  const switching = layout.data;
  const { id, revision, document } = c.resume.template;
  const close = () => {
    setOpen(false);
    layout.reset();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="editor-outline-option"
          aria-label="Switch template"
          title={document.name}
        >
          <PanelsTopLeft />
          <span>
            <span>Template</span>
            <span>
              {document.name} · v{revision}
            </span>
          </span>
          <ChevronRight />
        </button>
      </DialogTrigger>
      <DialogContent
        className={
          switching
            ? "h-[88dvh] max-h-[840px] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[min(94vw,990px)]"
            : "max-h-[88dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 sm:max-w-xl"
        }
      >
        {switching ? (
          <TemplateReview controller={c} record={switching} back={layout.reset} close={close} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="pr-6 text-2xl font-medium">Résumé template</DialogTitle>
              <DialogDescription>
                This résumé uses version {revision} of {document.name}. You can preview another
                layout with your own content.
              </DialogDescription>
            </DialogHeader>
            <div className="overflow-y-auto px-1">
              {(layout.error || templates.error) && (
                <p role="alert" className="text-sm text-destructive">
                  {layout.error?.message ?? templates.error?.message}
                </p>
              )}
              {(templates.isPending || layout.isPending) && (
                <p role="status" className="py-2 text-sm">
                  Loading templates…
                </p>
              )}
              {templates.data?.length === 0 && (
                <p className="py-3 text-sm text-muted-foreground">No saved templates available.</p>
              )}
              {templates.data?.map((row) => {
                const used = row.id === id;
                const current = used && row.revision === revision;
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 border-b py-3 text-sm"
                  >
                    <span className="truncate font-medium">
                      {row.name} · v{row.revision}
                    </span>
                    {current ? (
                      <span className="text-xs text-muted-foreground">Current template</span>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={layout.isPending}
                        onClick={() => layout.mutate(row.id)}
                      >
                        {used ? "Review updates" : "Review layout"} <ChevronRight />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
            <DialogFooter>
              <Button variant="ghost" asChild>
                <a href={`/templates/${id}`} target="_blank" rel="noreferrer">
                  Edit template <ExternalLink />
                </a>
              </Button>
              <Button variant="outline" onClick={close}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
