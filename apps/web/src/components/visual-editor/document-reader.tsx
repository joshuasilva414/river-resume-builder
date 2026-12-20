import { type ResolvedNode, type Resume, resolveDocument } from "@river/domain/workspace";
import { Monitor } from "lucide-react";
import { useMemo } from "react";
import { cn } from "~/lib/utils";

export function ReadingBlock({
  node,
  links = false,
  highlights,
}: {
  node: ResolvedNode;
  links?: boolean;
  highlights?: ReadonlySet<string>;
}) {
  if (node.kind !== "text") {
    return (
      <div
        className={cn(
          "min-w-0",
          node.kind === "row"
            ? "flex flex-wrap items-baseline gap-x-1 gap-y-1"
            : (node.style.gap ?? 0) >= 10
              ? "grid gap-6"
              : "grid gap-2",
        )}
        style={{ flexGrow: node.style.grow }}
      >
        {node.children.map((child) => (
          <ReadingBlock key={child.id} node={child} links={links} highlights={highlights} />
        ))}
      </div>
    );
  }
  const heading = node.style.borderBottom || (node.style.fontSize ?? 0) >= 15;
  const highlight = node.contentId && highlights?.has(node.contentId);
  const Element = heading ? "h2" : "p";
  return (
    <Element
      className={cn(
        "min-w-0",
        heading ? "text-2xl font-medium" : "whitespace-pre-wrap text-[15px] leading-6",
        links && node.fieldKey === "name" && "text-3xl",
        node.style.borderBottom && "mb-1 border-b pb-1",
        node.bullet && "relative pl-4",
      )}
      style={{
        flexGrow: node.style.grow,
        fontWeight: node.style.weight,
        fontStyle: node.style.italic ? "italic" : undefined,
      }}
    >
      {node.bullet && (
        <span className="absolute left-0 font-serif" aria-hidden>
          •
        </span>
      )}
      {node.spans.map((span, index) => {
        const Span = links && span.href ? "a" : "span";
        return (
          <Span
            // biome-ignore lint/suspicious/noArrayIndexKey: Formatting spans have no identity.
            key={index}
            href={links ? span.href : undefined}
            className={span.href ? "text-primary underline underline-offset-2" : undefined}
            style={{
              fontWeight: span.bold ? 700 : undefined,
              fontStyle: span.italic ? "italic" : undefined,
            }}
          >
            {highlight ? (
              <mark className="rounded-sm bg-primary/15 text-inherit">{span.text}</mark>
            ) : (
              span.text
            )}
          </Span>
        );
      })}
    </Element>
  );
}

/** A reflowable, read-only view for screens too small for the desktop canvas. */
export function DocumentReader({ resume, template }: { resume: Resume; template: boolean }) {
  const doc = useMemo(() => resolveDocument(resume), [resume]);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <p className="flex items-center justify-center gap-2 border-b bg-muted px-4 py-3 text-xs text-muted-foreground">
        <Monitor className="size-4 shrink-0" />
        <span>
          {template ? "Sample content." : "Reading view."}{" "}
          <span className="sm:hidden">Open on desktop to edit.</span>
          <span className="hidden sm:inline">Widen this window to at least 1,024 px to edit.</span>
        </span>
      </p>
      <article className="mx-auto max-w-2xl space-y-7 px-6 py-8 [overflow-wrap:anywhere]">
        {doc.children.map((section) => (
          <section key={section.id}>
            <ReadingBlock node={section} links />
          </section>
        ))}
        {!doc.children.length && <p className="text-muted-foreground">This document is empty.</p>}
      </article>
    </main>
  );
}
