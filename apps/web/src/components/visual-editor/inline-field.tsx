import type { FieldValue, RichText } from "@river/domain/workspace";
import { AddMarkStep, RemoveMarkStep } from "@tiptap/pm/transform";
import { type Editor, EditorContent, useEditorState } from "@tiptap/react";
import { Bold, Check, Italic, Link2, Unlink, X } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { jsonToSpans, useRichTextEditor } from "~/components/workspace/rich-text";
import { inputClass } from "~/components/workspace/value-input";
import { type FieldProps as BaseFieldProps, type FieldCaret, FieldFrame } from "./field-frame";
import { linkAddress } from "./field-input";
import { type ListEdit, pastedItems } from "./list-edit";
import { StructuredField } from "./structured-field";

type FieldProps = BaseFieldProps & {
  point?: { left: number; top: number };
  caret?: FieldCaret;
  editList?: ListEdit;
};

export function InlineField({ value, ...props }: FieldProps & { value: FieldValue }) {
  switch (value.kind) {
    case "text":
    case "bullet":
      return <TextField {...props} value={value.value ?? []} kind={value.kind} />;
    case "skill":
      return (
        <FieldFrame
          horizontal={props.horizontal}
          label={props.label}
          exit={props.exit}
          caret={props.caret}
        >
          <input
            className="visual-skill-input"
            aria-label={props.label}
            value={value.value ?? ""}
            maxLength={500}
            onChange={(e) => props.onChange({ kind: "skill", value: e.target.value }, "typing")}
            onPaste={(event) => {
              const input = event.currentTarget;
              if (
                !props.editList ||
                input.selectionStart !== 0 ||
                input.selectionEnd !== input.value.length
              )
                return;
              const items = pastedItems("skill", event.clipboardData.getData("text/plain"));
              if (!items) return;
              event.preventDefault();
              props.editList(items);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              const { value, selectionStart, selectionEnd } = event.currentTarget;
              if (props.editList && !value && event.key === "Backspace") {
                event.preventDefault();
                props.editList([]);
              }
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (!props.editList) return props.exit("done");
              if (!value.trim()) return props.editList([], "finish");
              props.editList(
                [
                  { kind: "skill", value: value.slice(0, selectionStart ?? value.length) },
                  { kind: "skill", value: value.slice(selectionEnd ?? value.length) },
                ],
                "start",
              );
            }}
          />
        </FieldFrame>
      );
    default:
      return <StructuredField {...props} value={value} />;
  }
}

/** Arrow keys can move the DOM caret one selectionchange event ahead of ProseMirror. */
function currentTextRange(editor: Editor) {
  const view = editor.view;
  const selection = view.dom.ownerDocument.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !view.dom.contains(range.commonAncestorContainer)) return editor.state.selection;
  const from = view.posAtDOM(range.startContainer, range.startOffset);
  const to = view.posAtDOM(range.endContainer, range.endOffset);
  return { from, to };
}

function TextField({
  value,
  label,
  point,
  caret,
  editList,
  horizontal,
  kind,
  onChange,
  exit,
}: FieldProps & { value: RichText; kind: "text" | "bullet" }) {
  const editor = useRichTextEditor({
    value,
    label,
    inline: true,
    onChange: (spans, transaction) => {
      const separate =
        transaction.getMeta("paste") ||
        transaction.steps.some(
          (step) => step instanceof AddMarkStep || step instanceof RemoveMarkStep,
        );
      onChange({ kind, value: spans }, separate ? undefined : "typing");
    },
  });
  useLayoutEffect(() => {
    if (!editor) return;
    // Tiptap's focus command waits a frame. Focus the mounted view synchronously so
    // the next keystroke after Enter or Tab lands in the new item.
    if (typeof caret === "object") {
      editor.commands.setTextSelection({ from: caret.from + 1, to: caret.to + 1 });
    } else {
      const position = point && editor.view.posAtCoords(point)?.pos;
      editor.commands.setTextSelection(
        position ?? (caret === "start" ? 1 : editor.state.doc.content.size - 1),
      );
    }
    editor.view.focus();
  }, [editor, point, caret]);
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold"),
      italic: editor?.isActive("italic"),
      link: editor?.isActive("link"),
    }),
  });
  const [url, setUrl] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  if (!editor) return null;
  const editLink = () => {
    setInvalid(false);
    setUrl(editor.getAttributes("link").href ?? "");
  };
  const closeLink = () => {
    setUrl(null);
    editor.commands.focus(undefined, { scrollIntoView: false });
  };
  const applyLink = () => {
    const href = linkAddress(url ?? "");
    if (!href) {
      setInvalid(true);
      return;
    }
    const chain = editor.chain().extendMarkRange("link");
    if (editor.state.selection.empty && !editor.isActive("link")) {
      chain
        .insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] })
        .run();
    } else chain.setMark("link", { href }).run();
    closeLink();
  };
  const tools =
    url !== null ? (
      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          applyLink();
        }}
      >
        <div className="flex items-center gap-1">
          <input
            className={`${inputClass} h-8 w-60`}
            aria-label="Link URL"
            aria-invalid={invalid}
            placeholder="https://…"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setInvalid(false);
            }}
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon-sm"
            aria-label="Apply link"
            title="Apply link"
          >
            <Check />
          </Button>
          {active?.link && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Remove link"
              title="Remove link"
              onClick={() => {
                editor.chain().extendMarkRange("link").unsetMark("link").run();
                closeLink();
              }}
            >
              <Unlink />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel link"
            title="Cancel link"
            onClick={closeLink}
          >
            <X />
          </Button>
        </div>
        {invalid && (
          <span role="alert" className="px-2 pb-1 text-xs text-destructive">
            Enter a website, mailto, or tel link.
          </span>
        )}
      </form>
    ) : (
      <>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Bold"
          title="Bold (⌘/Ctrl+B)"
          aria-pressed={active?.bold}
          onClick={() => editor.chain().focus().toggleMark("bold").run()}
        >
          <Bold />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Italic"
          title="Italic (⌘/Ctrl+I)"
          aria-pressed={active?.italic}
          onClick={() => editor.chain().focus().toggleMark("italic").run()}
        >
          <Italic />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Link"
          title="Link (⌘/Ctrl+K)"
          aria-pressed={active?.link}
          onClick={editLink}
        >
          <Link2 />
        </Button>
      </>
    );
  return (
    <FieldFrame
      horizontal={horizontal}
      label={label}
      tools={tools}
      onLink={editLink}
      cancelLink={url !== null ? closeLink : undefined}
      exit={exit}
    >
      <EditorContent
        editor={editor}
        onPasteCapture={(event) => {
          if (!editList || kind !== "bullet") return;
          const { doc } = editor.state;
          const selection = currentTextRange(editor);
          if (selection.from > 1 || selection.to < doc.content.size - 1) return;
          const items = pastedItems("bullet", event.clipboardData.getData("text/plain"));
          if (!items) return;
          event.preventDefault();
          event.stopPropagation();
          editList(items);
        }}
        onKeyDownCapture={(event) => {
          if (!editList || kind !== "bullet" || event.nativeEvent.isComposing) return;
          const { doc } = editor.state;
          if (!doc.textContent && event.key === "Backspace") {
            event.preventDefault();
            event.stopPropagation();
            editList([]);
          }
          if (event.key !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          const selection = currentTextRange(editor);
          if (event.shiftKey) {
            editor.chain().setTextSelection(selection).splitBlock().run();
            return;
          }
          if (!doc.textContent.trim()) return editList([], "finish");
          if (selection.from <= 1 && selection.to >= doc.content.size - 1) {
            editor.commands.clearContent();
            return;
          }
          editList(
            [
              { kind: "bullet", value: jsonToSpans(doc.cut(0, selection.from).toJSON()) },
              { kind: "bullet", value: jsonToSpans(doc.cut(selection.to).toJSON()) },
            ],
            "start",
          );
        }}
      />
    </FieldFrame>
  );
}
