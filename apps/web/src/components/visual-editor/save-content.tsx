import {
  type ContentGroup,
  type ContentNode,
  cloneContent,
  type ImportFacts,
  newIdentity,
  type SaveRecord,
} from "@river/domain/workspace";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkPlus, FileCheck, Layers } from "lucide-react";
import { Popover } from "radix-ui";
import { useMemo, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useRecordCommands, useRecords } from "~/components/workspace/queries";
import { inputClass } from "~/components/workspace/value-input";
import { importWorkspaceFacts } from "~/server/workspace";
import { factCopyInput, factCopyPlan } from "./fact-copy";

type Props = {
  block: ContentNode;
  parent?: ContentGroup;
  name: string;
  onSaved: (message: string) => void;
};

function SaveFacts({
  block,
  parent,
  onSaved,
  saving,
  setSaving,
}: Omit<Props, "name"> & {
  saving: boolean;
  setSaving: (value: boolean) => void;
}) {
  const facts = useRecords("fact");
  const contexts = useRecords("context");
  const client = useQueryClient();
  const [choice, setChoice] = useState<string>();
  const [pending, setPending] = useState<ImportFacts>();
  const [error, setError] = useState<string>();
  const plan = useMemo(
    () =>
      factCopyPlan(
        block,
        parent,
        facts.data?.map((row) => row.data) ?? [],
        choice === undefined
          ? undefined
          : choice === "new"
            ? { kind: "new" }
            : choice === "none"
              ? { kind: "ungrouped" }
              : { kind: "existing", id: choice.slice(3) },
      ),
    [block, parent, facts.data, choice],
  );
  const group = plan.groups.length === 1 ? plan.groups[0] : null;
  const destination = group?.destination;
  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const data = pending ?? factCopyInput(plan.groups);
      if (data.facts.length > 500 || data.contexts.length > 100)
        throw Error("Select a smaller block to save up to 500 facts in 100 contexts.");
      setPending(data);
      const result = await importWorkspaceFacts({ data });
      if (!result.ok) throw Error(result.error.title);
      await Promise.all(
        ["fact", "context"].map((kind) =>
          client.invalidateQueries({ queryKey: ["workspace", kind] }),
        ),
      );
      onSaved(
        `Saved ${data.facts.length} ${data.facts.length === 1 ? "fact" : "facts"} to the Fact Bank.`,
      );
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save facts.");
    } finally {
      setSaving(false);
    }
  };
  if (!pending && (facts.error || contexts.error))
    return (
      <p role="alert" className="text-sm text-destructive">
        Unable to check saved facts.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => {
            void facts.refetch();
            void contexts.refetch();
          }}
        >
          Try again
        </button>
      </p>
    );
  if (facts.isPending || contexts.isPending)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Checking saved facts…
      </p>
    );
  return (
    <div className="grid gap-3">
      {group && destination && (
        <label className="grid min-w-0 gap-2 text-[13px] font-medium">
          Fact context
          <select
            className={inputClass}
            value={
              destination.kind === "existing"
                ? `id:${destination.id}`
                : destination.kind === "new"
                  ? "new"
                  : "none"
            }
            disabled={saving || !!pending}
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="new">New · {group.label}</option>
            <option value="none">Ungrouped</option>
            {contexts.data?.map((row) => (
              <option key={row.id} value={`id:${row.id}`}>
                {row.data.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <p role="status" className="text-xs leading-5 text-muted-foreground">
        {pending
          ? "Saving a copy of the selected facts."
          : plan.count === 0
            ? "These values are already in the Fact Bank."
            : `${plan.count} new ${plan.count === 1 ? "fact" : "facts"}${group ? "" : ` in ${plan.groups.length} groups`}.${plan.skipped ? ` ${plan.skipped} already saved.` : ""} Existing facts stay unchanged.`}
      </p>
      <Button size="sm" disabled={saving || (!pending && !plan.count)} onClick={() => void save()}>
        <FileCheck /> {saving ? "Saving…" : pending ? "Retry saving facts" : "Save to Fact Bank"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function SaveContent({ block, parent, name, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef<{ block: ContentNode; name: string; input: SaveRecord } | null>(null);
  const commands = useRecordCommands();
  function done(message: string) {
    onSaved(message);
    setOpen(false);
  }
  async function saveLibrary() {
    const name = title.trim();
    if (!name || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (pending.current?.block !== block || pending.current.name !== name) {
        pending.current = {
          block,
          name,
          input: {
            id: newIdentity(),
            revision: 0,
            idempotencyKey: newIdentity(),
            payload: {
              kind: "content",
              data: { version: 1, name, content: cloneContent(block) },
            },
          },
        };
      }
      await commands.save.mutateAsync(pending.current.input);
      pending.current = null;
      done("Saved to the content library.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save content.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        setTitle(name.slice(0, 240));
        setError(null);
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          title="Save a copy to the library or Fact Bank"
          aria-label="Save a copy"
        >
          <BookmarkPlus />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="editor-popover w-80 p-4"
          align="end"
          collisionPadding={10}
          sideOffset={6}
          aria-label="Save a copy"
        >
          <Tabs defaultValue="library" className="gap-4">
            <TabsList aria-label="Save a copy to" className="w-full">
              <TabsTrigger disabled={saving} value="library">
                <Layers /> Library
              </TabsTrigger>
              <TabsTrigger disabled={saving} value="facts">
                <FileCheck /> Fact Bank
              </TabsTrigger>
            </TabsList>
            <TabsContent value="library">
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveLibrary();
                }}
              >
                <label className="grid gap-2 text-[13px] font-medium">
                  Library item name
                  <input
                    maxLength={240}
                    className={inputClass}
                    value={title}
                    disabled={saving}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <Button className="w-full" size="sm" disabled={saving || !title.trim()}>
                  {saving ? "Saving…" : "Save to library"}
                </Button>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
              </form>
            </TabsContent>
            <TabsContent value="facts">
              <SaveFacts
                block={block}
                parent={parent}
                onSaved={done}
                saving={saving}
                setSaving={setSaving}
              />
            </TabsContent>
          </Tabs>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
