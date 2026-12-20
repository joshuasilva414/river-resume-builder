import { type MouseEvent, useEffect, useEffectEvent, useRef } from "react";
import type { EditorController } from "./use-editor-controller";

/** WebKit doesn't focus a clicked button. Give controlled dialogs a consistent return target. */
export function openDialog(open: () => void) {
  return (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.focus({ preventScroll: true });
    open();
  };
}

/** Dialogs with several entry points or shortcuts don't have a single Radix trigger. */
export function useDialogFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus() {
      const current = document.activeElement;
      if (
        current instanceof HTMLElement &&
        current !== document.body &&
        !current.closest('[role="dialog"]')
      )
        opener.current = current;
    },
    onCloseAutoFocus(event: Event) {
      // Applying a change can already have focused its destination on the canvas.
      if (document.activeElement !== document.body || !opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus({ preventScroll: true });
      opener.current = null;
    },
  };
}

export function useEditorKeys(
  c: EditorController,
  {
    enabled,
    preview,
    help,
    exitPreview,
    onEscape,
  }: {
    enabled: boolean;
    preview: boolean;
    help: () => void;
    exitPreview: () => void;
    onEscape: () => void;
  },
) {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (
      !enabled ||
      event.isComposing ||
      !(target instanceof Element) ||
      target.closest('[role="dialog"], [role="alertdialog"], .editor-popover')
    )
      return;
    const modifier = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (modifier && key === "s") {
      event.preventDefault();
      // Let the focused field commit in its key handler before reading the latest draft.
      setTimeout(() => void c.draft.retry(), 0);
      return;
    }
    if (target.closest(".visual-field-popover")) return;
    const typing = target.closest('input, textarea, select, [contenteditable="true"]');
    if (typing && !target.closest(".visual-inline-editor")) return;
    if (modifier && (key === "z" || key === "y")) {
      event.preventDefault();
      event.stopPropagation();
      if (key === "y" || event.shiftKey) c.draft.redo();
      else c.draft.undo();
      return;
    }
    if (typing || c.editing || c.commands.drag.current) return;
    if (event.key === "Escape") {
      if (preview) exitPreview();
      else onEscape();
      return;
    }
    if (event.key === "?" && !modifier) {
      event.preventDefault();
      help();
      return;
    }
    if (preview) return;
    if (target.closest("button, a, summary") || !target.closest(".visual-stage")) return;
    const focused = target.closest<HTMLElement>("[data-visual-id]");
    if (focused && !c.selection.some((item) => item.id === focused.dataset.visualId)) return;
    if (modifier && !event.shiftKey && !event.altKey && key === "d" && c.canDuplicate) {
      event.preventDefault();
      if (!event.repeat) c.duplicate();
    } else if ((event.key === "Backspace" || event.key === "Delete") && c.selection.length) {
      event.preventDefault();
      event.stopPropagation();
      c.remove();
    } else if (
      event.altKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown") &&
      c.selection.length === 1
    ) {
      event.preventDefault();
      c.moveBy(event.key === "ArrowUp" ? -1 : 1);
    }
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => handle(event);
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, []);
}
