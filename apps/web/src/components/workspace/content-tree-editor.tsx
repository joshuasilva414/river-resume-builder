import {
  blankValue,
  type ContentNode,
  newIdentity,
  valueKindSchema,
} from "@river/domain/workspace";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { inputClass, ValueInput, ValueText } from "./value-input";

export const newField = (): ContentNode => ({
  kind: "field",
  id: newIdentity(),
  key: "detail",
  label: "New field",
  value: blankValue("text"),
  factIds: [],
});
export const newGroup = (): ContentNode => ({
  kind: "group",
  id: newIdentity(),
  key: "entry",
  label: "New group",
  definitionId: null,
  children: [],
});
/** Reusable content owns its values. Parent collections have no implicit relationship to saved copies. */
export function ContentTreeEditor({
  node,
  onChange,
  depth = 0,
  onBack,
}: {
  node: ContentNode;
  onChange: (node: ContentNode) => void;
  depth?: number;
  onBack?: () => void;
}) {
  const [active, setActive] = useState<string>();
  if (node.kind === "group") {
    const child = node.children.find((item) => item.id === active);
    if (child)
      return (
        <ContentTreeEditor
          key={child.id}
          node={child}
          depth={depth + 1}
          onBack={() => setActive(undefined)}
          onChange={(next) =>
            onChange({
              ...node,
              children: node.children.map((item) => (item.id === child.id ? next : item)),
            })
          }
        />
      );
  }
  return (
    <div className="min-w-0 space-y-3">
      {onBack && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(event) => {
            if (event.currentTarget.form?.reportValidity()) onBack();
          }}
        >
          ← Back to collection
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <label className="min-w-28 flex-1 text-xs text-muted-foreground">
          Label
          <input
            className={`${inputClass} mt-1 w-full`}
            maxLength={240}
            value={node.label}
            onChange={(event) => onChange({ ...node, label: event.target.value })}
          />
        </label>
        <label className="w-32 text-xs text-muted-foreground">
          Field key
          <input
            className={`${inputClass} mt-1 w-full`}
            required
            maxLength={160}
            value={node.key}
            onChange={(event) => onChange({ ...node, key: event.target.value })}
          />
        </label>
        {node.kind === "field" && (
          <label className="text-xs text-muted-foreground">
            Type
            <select
              className={`${inputClass} mt-1 block`}
              aria-label="Type"
              value={node.value.kind}
              onChange={(event) =>
                onChange({ ...node, value: blankValue(valueKindSchema.parse(event.target.value)) })
              }
            >
              {valueKindSchema.options.map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {node.kind === "field" ? (
        <ValueInput value={node.value} onChange={(value) => onChange({ ...node, value })} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(["field", "group"] as const).map((kind) => (
              <Button
                type="button"
                key={kind}
                variant="outline"
                size="sm"
                disabled={node.children.length >= 1000 || (kind === "group" && depth >= 6)}
                onClick={() => {
                  const child = kind === "group" ? newGroup() : newField();
                  onChange({ ...node, children: [...node.children, child] });
                  setActive(child.id);
                }}
              >
                <Plus />
                {kind === "field" ? "Field" : "Nested group"}
              </Button>
            ))}
          </div>
          <div className="max-h-[42dvh] divide-y overflow-y-auto">
            {node.children.map((child, index) => (
              <div
                key={child.id}
                className="flex items-center gap-1 py-2 [content-visibility:auto] [contain-intrinsic-size:auto_62px]"
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 flex-col gap-1 rounded p-1 text-left text-sm hover:bg-muted"
                  onClick={() => setActive(child.id)}
                >
                  <span className="w-full truncate font-medium">{child.label || child.key}</span>
                  <span className="w-full truncate text-xs text-muted-foreground">
                    <ContentSummary node={child} />
                  </span>
                </button>
                <div className="flex shrink-0 gap-1">
                  {([-1, 1] as const).map((direction) => (
                    <Button
                      type="button"
                      key={direction}
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move ${child.label} ${direction < 0 ? "up" : "down"}`}
                      disabled={index + direction < 0 || index + direction >= node.children.length}
                      onClick={() => {
                        const children = [...node.children];
                        children.splice(index, 1);
                        children.splice(index + direction, 0, child);
                        onChange({ ...node, children });
                      }}
                    >
                      {direction < 0 ? <ArrowUp /> : <ArrowDown />}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${child.label}`}
                    onClick={() =>
                      onChange({
                        ...node,
                        children: node.children.filter((item) => item.id !== child.id),
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
export function ContentSummary({ node }: { node: ContentNode }) {
  return node.kind === "field" ? (
    <span>
      <ValueText value={node.value} />
    </span>
  ) : (
    <span>
      {node.children.slice(0, 3).map((child) => (
        <span key={child.id} className="mr-2">
          <ContentSummary node={child} />
        </span>
      ))}
      {node.children.length > 3 ? "…" : ""}
    </span>
  );
}
