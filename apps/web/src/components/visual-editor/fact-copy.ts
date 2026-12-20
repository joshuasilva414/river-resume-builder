import { canonicalJson } from "@river/domain";
import {
  type CandidateFact,
  type ContentGroup,
  type ContentLeaf,
  type ContentNode,
  type FactContext,
  type ImportFacts,
  newIdentity,
  populated,
  sharedFactContext,
} from "@river/domain/workspace";
import { entryTitle } from "./content-labels";

type Destination = { kind: "new" } | { kind: "existing"; id: string } | { kind: "ungrouped" };
type CopyGroup = {
  label: string;
  kind: FactContext["kind"];
  destination: Destination;
  fields: ContentLeaf[];
};

function fieldsOf(nodes: ContentNode[]): ContentLeaf[] {
  return nodes.filter(
    (node): node is ContentLeaf => node.kind === "field" && populated(node.value),
  );
}

function inferDestination(group: ContentGroup, origins: Map<string, CandidateFact>): Destination {
  const id = sharedFactContext(group.children, origins);
  if (id === undefined) return { kind: "new" };
  return id ? { kind: "existing", id } : { kind: "ungrouped" };
}

export function factCopyPlan(
  block: ContentNode,
  parent: ContentGroup | undefined,
  facts: CandidateFact[],
  override?: Destination,
) {
  const origins = new Map(facts.map((fact) => [fact.id, fact]));
  const groups: CopyGroup[] = [];
  function collect(group: ContentGroup | undefined, children: ContentNode[]) {
    const fields = fieldsOf(children);
    if (fields.length) {
      const destination =
        override ?? (group ? inferDestination(group, origins) : { kind: "ungrouped" });
      groups.push({
        label:
          (group?.key === "entries" ? entryTitle(group) : group?.label)?.slice(0, 240) || "Profile",
        kind:
          group?.definitionId === "experience"
            ? "employment"
            : group?.definitionId === "education"
              ? "education"
              : group?.definitionId === "contact"
                ? "profile"
                : "custom",
        destination,
        fields,
      });
    }
    for (const child of children) if (child.kind === "group") collect(child, child.children);
  }
  if (block.kind === "field") collect(parent, [block]);
  else collect(block, block.children);
  const used = new Set(
    groups.flatMap(({ destination }) =>
      destination.kind === "new" ? [] : [destination.kind === "existing" ? destination.id : null],
    ),
  );
  const known = new Set(
    facts
      .filter((fact) => used.has(fact.contextId))
      .map((fact) => canonicalJson([fact.contextId, fact.key, fact.value])),
  );
  let skipped = 0;
  let count = 0;
  for (const group of groups) {
    const target = group.destination;
    const id = target.kind === "existing" ? target.id : null;
    group.fields = group.fields.filter((field) => {
      if (target.kind !== "new") {
        const key = canonicalJson([id, field.key, field.value]);
        if (known.has(key)) {
          skipped++;
          return false;
        }
        known.add(key);
      }
      count++;
      return true;
    });
  }
  return { groups, count, skipped };
}

export function factCopyInput(groups: CopyGroup[]): ImportFacts {
  const result: ImportFacts = { contexts: [], facts: [], idempotencyKey: newIdentity() };
  for (const { fields, destination, label, kind } of groups) {
    if (!fields.length) continue;
    const contextId =
      destination.kind === "existing"
        ? destination.id
        : destination.kind === "new"
          ? newIdentity()
          : null;
    if (contextId && destination.kind === "new")
      result.contexts.push({ id: contextId, label, kind });
    for (const field of fields)
      result.facts.push({
        id: newIdentity(),
        contextId,
        key: field.key,
        label: field.label || field.key,
        value: field.value,
        sourceId: null,
      });
  }
  return result;
}
