import { autoUpdate, flip, hide, offset, shift, useFloating } from "@floating-ui/react-dom";
import { Pencil } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { type PdfIndex, type PdfSelection, pdfSelectionTarget } from "./selection";

type Action = { target: PdfSelection; range: Range; page: HTMLElement };

export function SelectionAction({
  stage,
  index,
  edit,
}: {
  stage: RefObject<HTMLElement | null>;
  index: PdfIndex;
  edit: (selection: PdfSelection) => void;
}) {
  const [action, setAction] = useState<Action>();
  useEffect(() => {
    const update = () => {
      const selection = document.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return setAction(undefined);
      const range = selection.getRangeAt(0);
      const node = range.startContainer;
      const page = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
        ".proof-text",
      );
      if (!page || !stage.current?.contains(page) || !page.contains(range.endContainer))
        return setAction(undefined);
      const number = Number(page.dataset.pageNumber);
      const before = document.createRange();
      before.selectNodeContents(page);
      before.setEnd(node, range.startOffset);
      const target = pdfSelectionTarget(index, number, before.toString(), range.toString());
      setAction(target ? { target, range: range.cloneRange(), page } : undefined);
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [stage, index]);

  const { refs, floatingStyles, middlewareData, isPositioned } = useFloating({
    strategy: "fixed",
    placement: "top",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: { top: 75, bottom: 52 } }),
      shift({ padding: 12 }),
      hide(),
    ],
  });
  useLayoutEffect(() => {
    refs.setReference(
      action
        ? {
            getBoundingClientRect: () => action.range.getBoundingClientRect(),
            contextElement: action.page,
          }
        : null,
    );
  }, [action, refs]);
  if (!action) return null;
  return (
    <Button
      size="sm"
      ref={refs.setFloating}
      style={{
        ...floatingStyles,
        visibility: !isPositioned || middlewareData.hide?.referenceHidden ? "hidden" : "visible",
      }}
      className="z-20 max-w-64 shadow-md"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => edit(action.target)}
    >
      <Pencil /> <span className="truncate">Edit {action.target.label.toLowerCase()}</span>
    </Button>
  );
}
