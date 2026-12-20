import { autoUpdate, flip, hide, offset, shift, useFloating } from "@floating-ui/react-dom";
import type { FieldValue } from "@river/domain/workspace";
import { Check } from "lucide-react";
import { type ReactNode, useEffectEvent, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "~/components/ui/button";

export type FieldCaret = "start" | "end" | { from: number; to: number };
export type Exit = "done" | "outside" | "escape" | "next" | "previous";

export type FieldProps = {
  fieldKey: string;
  notify: (message: string) => void;
  horizontal: boolean;
  label: string;
  exit: (reason: Exit) => void;
  onChange: (value: FieldValue, source?: "typing") => void;
};

/** The résumé supplies the field bounds. The toolbar lives outside the zoomed, scrolling paper. */
export function FieldFrame({
  label,
  horizontal,
  caret,
  children,
  tools,
  exit,
  onLink,
  cancelLink,
}: Pick<FieldProps, "label" | "horizontal" | "exit"> & {
  caret?: FieldCaret;
  children?: ReactNode;
  tools?: ReactNode;
  onLink?: () => void;
  cancelLink?: () => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const { refs, floatingStyles, middlewareData, isPositioned, update } = useFloating({
    strategy: "fixed",
    placement: horizontal ? "bottom-start" : "top",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(9),
      flip({ padding: { top: 78, bottom: 54, left: 12, right: 12 } }),
      shift({ padding: 12 }),
      hide(),
    ],
  });
  const linking = !!cancelLink,
    structured = !children;
  const rich = !!onLink;
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    if (!rich) {
      refs.setReference(element);
      return;
    }
    // Stay still while typing. When text is highlighted, bring formatting to the selected words.
    let selected: Range | undefined;
    refs.setReference({
      contextElement: element,
      getBoundingClientRect: () => {
        const rect = selected?.getBoundingClientRect();
        return rect?.width ? rect : element.getBoundingClientRect();
      },
    });
    function positionSelection() {
      if (refs.floating.current?.contains(document.activeElement)) return;
      const selection = document.getSelection();
      const range =
        selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : undefined;
      const next = range && element?.contains(range.commonAncestorContainer) ? range : undefined;
      if (!selected && !next) return;
      selected = next;
      update();
    }
    document.addEventListener("selectionchange", positionSelection);
    return () => document.removeEventListener("selectionchange", positionSelection);
  }, [refs, update, rich]);
  const handleFocus = useEffectEvent((event: Event) => {
    if (!(event.target instanceof Node)) return;
    // A second click on the printed value should leave focus in the floating input.
    if (structured && event.type === "pointerdown" && event.target === field.current)
      event.preventDefault();
    if (field.current?.contains(event.target) || refs.floating.current?.contains(event.target))
      return;
    exit("outside");
  });
  // Remove the outgoing listener before the next field receives focus in its layout effect.
  useLayoutEffect(() => {
    const dismiss = (event: Event) => handleFocus(event);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
    };
  }, []);
  useLayoutEffect(() => {
    if ((structured || linking) && !isPositioned) return;
    const input =
      linking || structured
        ? refs.floating.current?.querySelector("input,select")
        : field.current?.querySelector("input");
    if (input === document.activeElement) return;
    if (input instanceof HTMLElement) input.focus({ preventScroll: true });
    if (!structured && !linking && input instanceof HTMLInputElement) {
      const offset = caret === "start" ? 0 : input.value.length;
      if (typeof caret === "object") input.setSelectionRange(caret.from, caret.to);
      else input.setSelectionRange(offset, offset);
    }
  }, [isPositioned, linking, refs, structured, caret]);
  return (
    <div
      className="visual-inline-editor"
      ref={field}
      onKeyDownCapture={(event) => {
        if (event.nativeEvent.isComposing) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        const fromToolbar = refs.floating.current?.contains(target);
        if (structured && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          exit("done");
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (cancelLink) cancelLink();
          else exit("escape");
        } else if (event.key === "Tab" && (!fromToolbar || structured)) {
          if (structured) {
            const fields = refs.floating.current?.querySelectorAll("input,select");
            if (fields && target !== fields[event.shiftKey ? 0 : fields.length - 1]) return;
          }
          event.preventDefault();
          event.stopPropagation();
          exit(event.shiftKey ? "previous" : "next");
        } else if (event.altKey && event.key === "F10") {
          event.preventDefault();
          refs.floating.current?.querySelector<HTMLElement>("button,input,select")?.focus();
        } else if (
          onLink &&
          !fromToolbar &&
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === "k"
        ) {
          event.preventDefault();
          onLink();
        } else if (
          fromToolbar &&
          event.key === "Enter" &&
          event.target instanceof HTMLInputElement &&
          !cancelLink
        ) {
          event.preventDefault();
          exit("done");
        }
      }}
    >
      {children}
      {createPortal(
        <section
          aria-label={`Edit ${label}`}
          ref={refs.setFloating}
          className="visual-field-popover flex items-center gap-1 rounded-lg border bg-popover p-1 font-sans text-sm text-popover-foreground shadow-lg"
          style={{
            ...floatingStyles,
            visibility:
              !isPositioned || middlewareData.hide?.referenceHidden ? "hidden" : "visible",
          }}
          onMouseDown={(event) => {
            if (event.target instanceof Element && event.target.closest("button"))
              event.preventDefault();
          }}
        >
          {tools}
          {!cancelLink && (
            <>
              {tools && <span className="mx-0.5 h-5 w-px bg-border" />}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Finish editing"
                title="Finish editing (Esc)"
                onClick={() => exit("done")}
              >
                <Check />
              </Button>
            </>
          )}
        </section>,
        document.body,
      )}
    </div>
  );
}
