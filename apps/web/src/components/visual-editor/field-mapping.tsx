import type { ContentNode, EntryDefinition, VisualTemplate } from "@river/domain/workspace";
import { inputClass, ValueText } from "~/components/workspace/value-input";

/** Match the same way as mapIntoDefinition, including single-value fields already claimed above. */
export function FieldMapping({
  nodes,
  definition,
  template,
  mapping,
  onChange,
}: {
  nodes: ContentNode[];
  definition: EntryDefinition;
  template: VisualTemplate;
  mapping: Record<string, string>;
  onChange: (mapping: Record<string, string>) => void;
}) {
  const used = new Set<string>();
  return (
    <div className="divide-y">
      {nodes.map((node) => {
        const compatible = definition.fields.filter((field) =>
          node.kind === "group" ? field.type === "group" : field.type === node.value.kind,
        );
        const key = mapping[node.id] ?? node.key;
        const target = compatible.find((field) => field.key === key && !used.has(key));
        const nested = template.definitions.find((item) => item.id === target?.definitionId);
        if (target && !target.repeat) used.add(target.key);
        return (
          <div key={node.id} className="py-3 text-[13px]">
            <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] items-center gap-4">
              <span className="min-w-0 break-words">
                <span className="font-medium">{node.label}</span>
                {node.kind === "field" && (
                  <span className="mt-1 block whitespace-pre-wrap text-xs leading-5 text-muted-foreground">
                    <ValueText value={node.value} />
                  </span>
                )}
              </span>
              <select
                aria-label={`Match ${node.label}`}
                className={`${inputClass} min-w-0 text-[13px]`}
                value={target?.key ?? ""}
                onChange={(event) => onChange({ ...mapping, [node.id]: event.target.value })}
              >
                <option value="">Keep in Unused</option>
                {compatible.map((field) => (
                  <option
                    key={field.id}
                    value={field.key}
                    disabled={field !== target && used.has(field.key)}
                  >
                    {field.label}
                    {field.repeat ? " (repeatable)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {node.kind === "group" && nested && (
              <details open className="mt-2 border-l pl-3">
                <summary className="cursor-pointer py-1 text-xs font-medium text-muted-foreground">
                  {node.children.length} {node.children.length === 1 ? "field" : "fields"}
                </summary>
                <FieldMapping
                  nodes={node.children}
                  definition={nested}
                  template={template}
                  mapping={mapping}
                  onChange={onChange}
                />
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
