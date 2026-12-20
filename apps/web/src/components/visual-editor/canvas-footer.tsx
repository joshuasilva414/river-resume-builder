import { Keyboard, Maximize2, Minimize2, Minus, MousePointer2, Plus, Scan } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { openDialog, useDialogFocus } from "./editor-keys";
import { EditorOutline } from "./editor-outline";
import type { EditorController } from "./use-editor-controller";

const zoomLevels = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

export function CanvasFooter({
  controller: c,
  pageFit,
  scale,
  fit,
  onScale,
  area,
  onArea,
  compact,
  focused,
  onFocus,
  onHelp,
}: {
  controller: EditorController;
  pageFit?: ReactNode;
  scale: "fit" | number;
  fit: number;
  onScale: (scale: "fit" | number) => void;
  area: boolean;
  onArea: (area: boolean) => void;
  compact: boolean;
  focused: boolean;
  onFocus: () => void;
  onHelp: () => void;
}) {
  const editing = c.content?.kind === "field" && c.editing && c.content.value.kind;
  const zoom = scale === "fit" ? fit : scale;
  const smaller = zoomLevels.findLast((level) => level < zoom - 0.005);
  const larger = zoomLevels.find((level) => level > zoom + 0.005);
  return (
    <footer className="editor-footer">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Keyboard shortcuts"
          aria-haspopup="dialog"
          title="Keyboard shortcuts (?)"
          onClick={openDialog(onHelp)}
        >
          <Keyboard />
        </Button>
        {compact && !focused && <EditorOutline controller={c} compact />}
        {c.mode === "template" ? (
          <Button
            size="sm"
            variant={area ? "secondary" : "ghost"}
            aria-pressed={area}
            onClick={() => onArea(!area)}
          >
            {area ? <Scan /> : <MousePointer2 />}
            {area ? "Area selection" : "Select area"}
          </Button>
        ) : (
          <span className="truncate text-xs text-muted-foreground">
            {c.editing
              ? editing === "skill"
                ? "Enter for another skill · Esc to finish"
                : editing === "bullet"
                  ? "Enter for another bullet · Esc to finish"
                  : "Tab for next field · Esc to finish"
              : c.selection.length > 1
                ? `${c.selection.length} blocks selected`
                : c.content?.kind === "field"
                  ? "Click again or press Enter to edit"
                  : "Click a blank or double-click text"}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {pageFit && (
          <>
            {pageFit}
            <span className="mx-1 h-4 w-px bg-border" />
          </>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={!smaller}
          onClick={() => smaller && onScale(smaller)}
        >
          <Minus />
        </Button>
        <select
          aria-label="Canvas zoom"
          className="h-8 cursor-pointer rounded bg-transparent px-1 text-xs font-medium tabular-nums hover:bg-muted"
          value={scale}
          onChange={(event) =>
            onScale(event.target.value === "fit" ? "fit" : Number(event.target.value))
          }
        >
          <option value="fit">Fit · {Math.round(100 * fit)}%</option>
          {zoomLevels.map((level) => (
            <option key={level} value={level}>
              {Math.round(level * 100)}%
            </option>
          ))}
        </select>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={!larger}
          onClick={() => larger && onScale(larger)}
        >
          <Plus />
        </Button>
        <span className="mx-2 h-4 w-px bg-border" />
        <Button
          size="sm"
          variant="ghost"
          aria-label={focused ? "Exit focus mode" : "Focus mode"}
          aria-pressed={focused}
          title={focused ? "Show panels (Esc)" : "Focus mode · hide both panels"}
          onClick={onFocus}
        >
          {focused ? <Minimize2 /> : <Maximize2 />}
          <span>{focused ? "Exit focus" : "Focus"}</span>
        </Button>
      </div>
    </footer>
  );
}

type Shortcut = [action: string, binding: string, alternate?: string];

function Shortcuts({ title, items }: { title: string; items: Shortcut[] }) {
  return (
    <section>
      <h3 className="mb-2 font-serif text-lg font-medium">{title}</h3>
      <dl className="space-y-1">
        {items.map(([action, ...bindings]) => (
          <div key={action} className="flex min-h-6 items-center justify-between gap-3 text-[13px]">
            <dt>{action}</dt>
            <dd className="flex shrink-0 items-center gap-1.5">
              {bindings.map((binding, i) => (
                <span key={binding}>
                  {i > 0 && <span className="mr-1.5 text-xs text-muted-foreground">or</span>}
                  <kbd className="rounded border bg-muted/60 px-1.5 py-0.5 font-sans text-xs font-medium shadow-xs">
                    {binding}
                  </kbd>
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function EditorShortcuts({ resume, onClose }: { resume: boolean; onClose: () => void }) {
  const dialogFocus = useDialogFocus();
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = mac ? "⌘" : "Ctrl";
  const alt = mac ? "Option" : "Alt";
  const selection: Shortcut[] = [
    ["Select multiple blocks", "Shift click"],
    ["Move up or down", `${alt} ↑`, `${alt} ↓`],
    ["Remove selection", "Delete", "Backspace"],
  ];
  if (resume) selection.push(["Duplicate an entry or item", `${mod} D`]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto sm:max-w-3xl" {...dialogFocus}>
        <DialogHeader>
          <DialogTitle className="text-2xl">Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            {resume
              ? "Click an empty field to start typing. Double-click existing text to place the cursor."
              : "Select a block on the page to work with its layout."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-9">
          <div className="space-y-5">
            {resume && (
              <Shortcuts
                title="Text and fields"
                items={[
                  ["Edit selection", "Enter", "F2"],
                  ["Next or previous", "Tab", "Shift Tab"],
                  ["Bold or italic", `${mod} B`, `${mod} I`],
                  ["Add or edit link", `${mod} K`],
                  ["Focus toolbar", `${alt} F10`],
                  ["Finish editing", "Esc"],
                ]}
              />
            )}
            {resume && (
              <Shortcuts
                title="Bullets and skills"
                items={[
                  ["Split or add an item", "Enter"],
                  ["Line break in a bullet", "Shift Enter"],
                  ["Finish on an empty item", "Enter"],
                ]}
              />
            )}
            {!resume && <Shortcuts title="Selection" items={selection} />}
            {resume && (
              <p className="border-t pt-4 text-[13px] leading-5 text-muted-foreground">
                Paste a list into a blank bullet or skill to add several items at once. You can also
                select the entire field before pasting.
              </p>
            )}
          </div>
          <div className="space-y-5">
            {resume && <Shortcuts title="Selection" items={selection} />}
            <Shortcuts
              title="Document"
              items={[
                ["Undo or redo", `${mod} Z`, `${mod} Shift Z`],
                ["Save now", `${mod} S`],
                ["Exit focus mode", "Esc"],
                ["Show shortcuts", "?"],
              ]}
            />
            <Shortcuts
              title="PDF preview"
              items={[
                ["Previous or next page", "←", "→"],
                ["First or last page", "Home", "End"],
                ["Return to editor", "Esc"],
              ]}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
