import {
  contentFromFacts,
  contentValueKey,
  type FieldMapping,
  mapContent,
  mapIntoDefinition,
} from "./content";
import { bindGroup } from "./mapping";
import {
  type CandidateFact,
  type ContentGroup,
  type ContentNode,
  type EntryDefinition,
  type FactContext,
  hasValue,
  newIdentity,
  populated,
  type Resume,
  type VisualTemplate,
} from "./model";

export type InsertionSource = {
  node: ContentNode;
  entries?: ContentGroup[];
  unusedId?: string;
  relatedFacts?: ReadonlySet<string>;
};

/** A flat destination gets fields. A collection gets a separate entry for each fact context. */
export function factsForInsertion(
  facts: CandidateFact[],
  contexts: FactContext[],
  bank: CandidateFact[] = facts,
): InsertionSource {
  const node = contentFromFacts(facts, "Selected facts");
  const byContext = new Map<string | null, ContentGroup>();
  facts.forEach((fact, index) => {
    const child = node.children[index];
    if (!child) return;
    const existing = byContext.get(fact.contextId);
    if (existing) existing.children.push(child);
    else
      byContext.set(fact.contextId, {
        ...node,
        id: newIdentity(),
        label: contexts.find((context) => context.id === fact.contextId)?.label ?? "Selected facts",
        children: [child],
      });
  });
  const context = byContext.size === 1 && facts[0]?.contextId;
  const relatedFacts = context
    ? new Set(bank.filter((fact) => fact.contextId === context).map((fact) => fact.id))
    : undefined;
  return { node, entries: [...byContext.values()], relatedFacts };
}

function matchingField(node: ContentNode, definition: EntryDefinition) {
  return definition.fields.find(
    (field) =>
      field.key === node.key &&
      (node.kind === "group" ? field.type === "group" : field.type === node.value.kind),
  );
}

function nodesForTarget(source: InsertionSource, definition: EntryDefinition) {
  const { node } = source;
  const direct = node.kind === "group" ? node.children : [node];
  const fields = definition.fields.filter((field) => field.type === "group");
  const groupField =
    node.kind === "group" && node.definitionId
      ? fields.find((field) => field.definitionId === node.definitionId)
      : undefined;
  if (groupField) return [{ ...node, key: groupField.key }];
  if (direct.some((item) => matchingField(item, definition))) return direct;
  const [only] = fields;
  if (!only || fields.length !== 1) return direct;
  const entries = source.entries ?? [
    node.kind === "group"
      ? node
      : {
          kind: "group" as const,
          id: newIdentity(),
          definitionId: null,
          label: only.label,
          key: only.key,
          children: [node],
        },
  ];
  return entries.map((entry) => ({ ...entry, key: only.key }));
}

function matchCount(
  nodes: ContentNode[],
  definition: EntryDefinition,
  template: VisualTemplate,
): number {
  let count = 0;
  const taken = new Set<string>();
  for (const node of nodes) {
    const field = matchingField(node, definition);
    if (!field || taken.has(field.key)) continue;
    if (!field.repeat) taken.add(field.key);
    if (node.kind === "field") {
      if (populated(node.value)) count++;
    } else {
      const nested = template.definitions.find((item) => item.id === field.definitionId);
      if (nested) count += matchCount(node.children, nested, template);
    }
  }
  return count;
}

export type InsertionTarget = {
  group: ContentGroup;
  path: ContentGroup[];
  definition: EntryDefinition;
  nodes: ContentNode[];
  matches: number;
};

/** Prefer a full match. Only infer an existing role from facts with unambiguous origin IDs. */
export function insertionTargets(resume: Resume, source: InsertionSource, selectedId?: string) {
  const template = resume.template.document;
  const targets: InsertionTarget[] = [];
  function visit(children: ContentNode[], path: ContentGroup[]) {
    for (const group of children) {
      if (group.kind !== "group") continue;
      const definition = template.definitions.find((item) => item.id === group.definitionId);
      if (!definition) continue;
      const nodes = nodesForTarget(source, definition);
      const matches = matchCount(nodes, definition, template);
      targets.push({ group, path, definition, nodes, matches });
      visit(group.children, [...path, group]);
    }
  }
  visit(resume.sections, []);
  const selected = targets.find(({ group }) => group.id === selectedId);
  const best = targets.reduce<InsertionTarget | undefined>(
    (best, item) => (item.matches > (best?.matches ?? 0) ? item : best),
    undefined,
  );
  const related = source.relatedFacts
    ? targets.filter(
        (target) =>
          target.matches &&
          target.matches === best?.matches &&
          target.group.children.some(
            (item) =>
              item.kind === "field" && item.factIds.some((id) => source.relatedFacts?.has(id)),
          ),
      )
    : [];
  const keepEntriesSeparate =
    (source.entries?.length ?? 0) > 1 ||
    (source.node.kind === "group" &&
      !!source.node.definitionId &&
      source.node.definitionId === selected?.group.definitionId);
  const suggested =
    selected?.matches && selected.matches === best?.matches && !keepEntriesSeparate
      ? selected
      : related.length === 1
        ? related[0]
        : (best ?? selected);
  return { targets, suggested };
}

/** The review and the command use the same plan. Replaced values stay recoverable after reload. */
export function planInsertion(
  resume: Resume,
  source: InsertionSource,
  target: InsertionTarget,
  mapping: FieldMapping,
  includeDuplicates = false,
) {
  const { group, definition, nodes } = target;
  const { accepted, unused } = mapIntoDefinition(nodes, definition, mapping);
  const existing = new Map(
    group.children.filter(hasValue).map((item) => [contentValueKey(item), item]),
  );
  const duplicates: ContentNode[] = [];
  const incoming: ContentNode[] = [];
  function add(node: ContentNode) {
    if (!hasValue(node)) return;
    const same = existing.get(contentValueKey(node));
    if (same) {
      duplicates.push(same);
      if (!includeDuplicates) {
        if (source.unusedId) unused.push(node);
        return;
      }
    }
    incoming.push(node);
  }
  for (const node of accepted) {
    if (node.kind === "field") {
      add(node);
      continue;
    }
    const field = matchingField(node, definition);
    if (!field?.definitionId) continue;
    const bound = bindGroup(node, resume.template.document, field.definitionId, mapping);
    unused.push(...bound.unused);
    add(bound.group);
  }
  const replaced: ContentNode[] = [];
  if (!incoming.length) return { next: resume, incoming, replaced, unused, duplicates };
  const retained = group.children.filter((child) => {
    const replace =
      incoming.some((node) => node.key === child.key) &&
      !definition.fields.find((field) => field.key === child.key)?.repeat;
    if (replace && hasValue(child)) replaced.push(child);
    return !replace;
  });
  const next: Resume = {
    ...resume,
    sections: mapContent(resume.sections, group.id, () => ({
      ...group,
      children: [...retained, ...incoming],
    })),
    unused: [
      ...resume.unused.filter((node) => node.id !== source.unusedId),
      ...replaced,
      ...unused,
    ],
  };
  return { next, incoming, replaced, unused, duplicates };
}
