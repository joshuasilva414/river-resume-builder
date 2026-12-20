import {
  blankGroup,
  type ContentGroup,
  type ContentNode,
  type TemplateField,
} from "@river/domain/workspace";
import {
  AlignLeft,
  BriefcaseBusiness,
  ContactRound,
  FileText,
  GraduationCap,
  GripVertical,
  ListTree,
  type LucideIcon,
  Plus,
  Shapes,
} from "lucide-react";
import { Popover } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { entryDates, entryName, entryRole } from "./content-labels";
import { documentStartDrag } from "./drag";
import { JobPicker } from "./job-picker";
import { NewTemplateSection, TemplateControls } from "./template-controls";
import type { EditorController } from "./use-editor-controller";

const icons = new Map<string, LucideIcon>([
  ["contact", ContactRound],
  ["summary", AlignLeft],
  ["experiences", BriefcaseBusiness],
  ["educations", GraduationCap],
  ["skills", Shapes],
]);

function AddEntry({
  fields,
  group,
  onAdd,
}: {
  fields: TemplateField[];
  group: ContentGroup;
  onAdd: (key: string) => void;
}) {
  const [first] = fields;
  if (!first) return null;
  const label = fields.length === 1 ? `Add ${first.label.toLowerCase()}` : `Add to ${group.label}`;
  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      title={label}
      aria-label={label}
      className="mr-1.5 text-muted-foreground hover:text-primary [&_svg]:size-3.5"
      onClick={fields.length === 1 ? () => onAdd(first.key) : undefined}
    >
      <Plus />
    </Button>
  );
  if (fields.length === 1) return trigger;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          className="editor-popover grid p-1"
          aria-label={label}
        >
          {fields.map((field) => (
            <Popover.Close asChild key={field.id}>
              <Button
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => onAdd(field.key)}
              >
                <Plus /> {field.label}
              </Button>
            </Popover.Close>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SectionRow({
  section,
  controller: c,
  close,
}: {
  section: ContentNode;
  controller: EditorController;
  close: () => void;
}) {
  const Icon = icons.get(section.key) ?? FileText;
  if (section.kind !== "group") return null;
  const template = c.resume.template.document;
  const definition = template.definitions.find((item) => item.id === section.definitionId);
  if (!definition) return null;
  const entries = section.children.filter((node) => node.kind === "group");
  const names = entries.map(entryName);
  const repeated = new Set<string>();
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) repeated.add(name);
    seen.add(name);
  }
  const active = c.path[0]?.id === section.id;
  const jump = (id: string) => {
    close();
    c.reveal(id);
  };
  return (
    <div
      className="editor-outline-section"
      data-section-id={section.id}
      data-section-label={section.label}
    >
      <div className="editor-outline-row" data-active={active || undefined}>
        <button
          type="button"
          className="editor-outline-handle"
          aria-label={`Reorder ${section.label}`}
          title="Drag to reorder sections"
          onPointerDown={(event) => {
            const source = event.currentTarget.closest<HTMLElement>("[data-section-id]");
            const outline = source?.parentElement;
            if (!source || !outline) return;
            const selection = {
              id: `${section.id}:${definition.layout.id}`,
              layoutId: definition.layout.id,
              definitionId: definition.id,
              contentId: section.id,
            };
            documentStartDrag(event, c.commands.drag, {
              sourceId: section.id,
              source,
              label: section.label,
              hint: "Drop between sections",
              select: () => c.commands.select(selection),
              targets: () =>
                [...outline.querySelectorAll<HTMLElement>("[data-section-id]")].map((element) => ({
                  id: element.dataset.sectionId ?? "",
                  label: element.dataset.sectionLabel ?? "",
                  element,
                })),
              drop: (id, position) => c.commands.move(selection, id, position, true),
            });
          }}
          onClick={() => jump(section.id)}
        >
          <Icon className="size-4" />
          <GripVertical className="size-4" />
        </button>
        <button
          type="button"
          className="min-w-0 flex-1 truncate py-2 text-left text-[13px] font-medium"
          aria-current={active ? "location" : undefined}
          title={section.label}
          onClick={() => jump(section.id)}
        >
          {section.label}
        </button>
        {c.mode === "resume" && (
          <AddEntry
            fields={definition.fields.filter((field) => field.repeat)}
            group={section}
            onAdd={(key) => {
              close();
              c.commands.add(section.id, key);
            }}
          />
        )}
      </div>
      {c.mode === "resume" && entries.length > 0 && (
        <div className="my-1 ml-4 border-l pl-2">
          {entries.map((entry, index) => {
            const name = names[index] ?? entry.label;
            const role = entryRole(entry);
            const dates = entryDates(entry);
            const detail = role && role !== name ? role : dates;
            const description = [name, role !== name && role, dates].filter(Boolean).join(" · ");
            return (
              <button
                type="button"
                key={entry.id}
                title={description}
                className="block w-full truncate rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=location]:font-semibold aria-[current=location]:text-primary"
                aria-current={c.path[1]?.id === entry.id ? "location" : undefined}
                onClick={() => jump(entry.id)}
              >
                {name}
                {repeated.has(name) && (
                  <span className="mt-0.5 block truncate text-[11px] font-normal">
                    {detail || `Entry ${index + 1}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Outline({ controller: c, close }: { controller: EditorController; close: () => void }) {
  const nav = useRef<HTMLElement>(null);
  const current = c.path[1]?.id ?? c.path[0]?.id;
  useEffect(() => {
    if (!current || !nav.current) return;
    const active = nav.current.querySelectorAll('[aria-current="location"]');
    active[active.length - 1]?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const template = c.resume.template.document;
  const missing = template.sections.filter(
    (section) => !c.resume.sections.some((node) => node.key === section.key),
  );
  return (
    <aside className="editor-outline" aria-label="Document outline">
      <div className="editor-outline-scroll">
        <h2 className="mb-3 px-2 text-[22px] font-medium">Outline</h2>
        <nav ref={nav} className="space-y-1" aria-label="Document sections">
          {c.resume.sections.map((section) => (
            <SectionRow key={section.id} section={section} controller={c} close={close} />
          ))}
        </nav>
        {c.mode === "template" && <NewTemplateSection controller={c} close={close} />}
        {c.mode === "resume" && missing.length > 0 && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <Button variant="ghost" size="sm" className="mt-2 w-full justify-start text-primary">
                <Plus /> Add section
              </Button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="start"
                sideOffset={4}
                className="editor-popover grid min-w-44 p-1"
                aria-label="Add section"
              >
                {missing.map((section) => (
                  <Popover.Close key={section.id} asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="justify-start"
                      onClick={() => {
                        const group = blankGroup(
                          template,
                          section.definitionId,
                          section.key,
                          section.label,
                        );
                        c.updateResume((resume) => ({
                          ...resume,
                          sections: [...resume.sections, group],
                        }));
                        close();
                        c.reveal(group.id, true);
                      }}
                    >
                      {section.label}
                    </Button>
                  </Popover.Close>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
      <div className="space-y-1 border-t p-3">
        {c.mode === "resume" && <JobPicker controller={c} />}
        <TemplateControls controller={c} />
      </div>
    </aside>
  );
}

export function EditorOutline({
  controller,
  compact,
}: {
  controller: EditorController;
  compact: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const outline = <Outline controller={controller} close={() => setOpen(false)} />;
  if (!compact) return outline;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button size="sm" variant="ghost">
          <ListTree /> Outline
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="top"
          sideOffset={8}
          collisionPadding={10}
          className="editor-popover w-64"
          aria-label="Open outline"
        >
          {outline}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
