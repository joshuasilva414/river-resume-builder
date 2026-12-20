import { blankGroup, cloneContent, sharedFactContext } from "./content";
import { createJobFactRanker } from "./job-ranking";
import {
  type CandidateFact,
  type ContentItem,
  type ContentLeaf,
  type ContentNode,
  type EntryDefinition,
  type FactContext,
  hasValue,
  populated,
  type Resume,
} from "./model";
import { valueSpans } from "./resolve";

type Sources = {
  library: ContentItem[];
  facts: CandidateFact[];
  contexts: FactContext[];
  picks: string[];
};

type Source = {
  origin: "library" | "facts";
  context?: FactContext["kind"];
  fields: ContentLeaf[];
};

export type DraftChoice = {
  sectionId: string;
  origin: Source["origin"];
  included: boolean;
  picked: boolean;
  node: ContentNode;
};

const text = (field: ContentLeaf) =>
  valueSpans(field.value)
    .map((span) => span.text)
    .join("")
    .trim()
    .toLowerCase();
const filled = (node: ContentNode): node is ContentLeaf =>
  node.kind === "field" && populated(node.value);

function sources({ library, facts, contexts }: Sources) {
  const result: Source[] = [];
  function visit(node: ContentNode) {
    const fields = (node.kind === "group" ? node.children : [node]).filter(filled);
    if (fields.length) result.push({ origin: "library", fields });
    if (node.kind === "group")
      for (const child of node.children) if (child.kind === "group") visit(child);
  }
  for (const item of library) visit(item.content);
  const kinds = new Map(contexts.map((context) => [context.id, context.kind]));
  const byId = new Map<string | null, Source>();
  for (const fact of facts) {
    if (!populated(fact.value)) continue;
    const group = byId.get(fact.contextId) ?? {
      origin: "facts",
      context: fact.contextId ? kinds.get(fact.contextId) : undefined,
      fields: [],
    };
    group.fields.push({
      kind: "field",
      id: fact.id,
      factIds: [fact.id],
      key: fact.key,
      label: fact.label,
      value: fact.value,
    });
    byId.set(fact.contextId, group);
  }
  return [...result, ...byId.values()];
}

function priorities(job: Resume["job"], { facts, picks }: Sources) {
  const selected = new Set(picks);
  const scores = new Map<string, number>();
  if (job) {
    const rank = createJobFactRanker(facts);
    for (const { fact, duplicates, score } of rank({
      role: job.title.split(" · ")[0] ?? "",
      description: job.description,
    })) {
      scores.set(fact.id, score);
      for (const other of duplicates) scores.set(other.id, score);
    }
  }
  return (fields: ContentLeaf[]) => {
    let score = 0,
      pickCount = 0;
    for (const field of fields)
      for (const id of field.factIds) {
        score = Math.max(score, scores.get(id) ?? 0);
        if (selected.has(id)) pickCount++;
      }
    return { picked: pickCount > 0, score, pickCount };
  };
}

type Ranked = { pickCount: number; score: number };
function byPriority(left: Ranked, right: Ranked) {
  return right.pickCount - left.pickCount || right.score - left.score;
}

function matches(field: ContentLeaf, definition: EntryDefinition) {
  return definition.fields.some(
    (target) => target.key === field.key && target.type === field.value.kind,
  );
}

function recency(fields: ContentLeaf[]) {
  const end =
    fields.find((field) => field.key === "end") ?? fields.find((field) => field.key === "start");
  const date = end?.value.kind === "date" && end.value.value;
  if (!date) return 0;
  if (date.precision === "present") return Number.MAX_SAFE_INTEGER;
  return date.year * 12 + (date.precision === "year" ? 0 : date.month);
}

// A curated copy and the original facts may have different bullet choices. Keep the higher-ranked set.
function distinctEntries<T extends { fields: ContentLeaf[] }>(
  ranked: T[],
  origins: ReadonlyMap<string, CandidateFact>,
) {
  const seen = new Set<string>();
  return ranked.filter(({ fields }) => {
    const context = sharedFactContext(fields, origins);
    const identity = fields.filter((field) =>
      ["employer", "role", "institution", "degree"].includes(field.key),
    );
    const signature = JSON.stringify([
      context,
      (context ? identity : fields).map((field) => [field.key, text(field)]).sort(),
    ]);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
}

/** Match the template’s semantic fields. Proposed values remain independent from their saved sources. */
export function suggestDraft(resume: Resume, input: Sources): DraftChoice[] {
  const template = resume.template.document;
  const groups = sources(input);
  const priority = priorities(resume.job, input);
  const origins = new Map(input.facts.map((fact) => [fact.id, fact]));
  const result: DraftChoice[] = [];
  for (const section of resume.sections) {
    if (section.kind !== "group" || (section.key !== "contact" && hasValue(section))) continue;
    const definition = template.definitions.find((item) => item.id === section.definitionId);
    if (!definition) continue;
    function add(origin: Source["origin"], node: ContentNode, picked: boolean, included = true) {
      result.push({ sectionId: section.id, origin, node, picked, included });
    }
    if (section.key === "skills" || section.key === "summary") {
      const skills = section.key === "skills";
      const target = definition.fields.find(
        (field) =>
          field.key === section.key &&
          (skills ? field.type === "skill" && field.repeat : field.type === "text"),
      );
      if (!target) continue;
      const options = groups
        .flatMap(({ fields, origin }) =>
          fields.flatMap((field) =>
            field.key === target.key && field.value.kind === target.type
              ? [{ origin, field, ...priority([field]) }]
              : [],
          ),
        )
        .sort(byPriority);
      const seen = new Set<string>();
      for (const { origin, field, picked } of options) {
        const key = text(field);
        if (seen.has(key)) continue;
        seen.add(key);
        add(
          origin,
          { ...cloneContent(field), label: target.label },
          picked,
          seen.size <= (skills ? 12 : 1),
        );
        if (seen.size === (skills ? 36 : 6)) break;
      }
    } else if (section.key === "contact") {
      const existing = section.children.filter(filled);
      const name = existing.find((field) => field.key === "name");
      const candidates = groups.flatMap(({ origin, context, fields }) => {
        if (context && context !== "profile") return [];
        if (!fields.some((field) => ["name", "email", "phone"].includes(field.key))) return [];
        if (name && fields.some((field) => field.key === "name" && text(field) !== text(name)))
          return [];
        const usable = definition.fields.flatMap((target) => {
          if (existing.some((current) => current.key === target.key)) return [];
          return fields.filter(
            (field) => field.key === target.key && field.value.kind === target.type,
          );
        });
        if (ambiguous(usable, definition) || !usable.length) return [];
        return [{ origin, fields: usable }];
      });
      const best = candidates.sort((a, b) => b.fields.length - a.fields.length)[0];
      if (best) for (const field of best.fields) add(best.origin, cloneContent(field), false);
    } else if (section.key === "experiences" || section.key === "educations") {
      const education = section.key === "educations";
      const slot = definition.fields.find(
        (field) => field.type === "group" && field.repeat && field.key === "entries",
      );
      const entry = template.definitions.find((item) => item.id === slot?.definitionId);
      if (!slot || !entry) continue;
      const options = groups.flatMap(({ origin, context, fields }) => {
        if (origin === "facts" && context !== (education ? "education" : "employment")) return [];
        const compatible = fields.filter((field) => matches(field, entry));
        if (
          !compatible.some((field) => field.key === (education ? "institution" : "employer")) ||
          ambiguous(compatible, entry)
        )
          return [];
        const bullets = compatible
          .filter((field) => field.value.kind === "bullet")
          .map((field) => ({ field, ...priority([field]) }))
          .sort(byPriority)
          .slice(0, 20);
        const chosen = [
          ...compatible.filter((field) => field.value.kind !== "bullet"),
          ...bullets.map((item) => item.field),
        ];
        return [{ origin, fields: chosen, recency: recency(chosen), ...priority(chosen) }];
      });
      const ranked = options.sort((a, b) => byPriority(a, b) || b.recency - a.recency);
      const unique = distinctEntries(ranked, origins).slice(0, 12);
      const initial = new Set(unique.slice(0, education ? 2 : 3));
      for (const option of unique.sort((a, b) => b.recency - a.recency)) {
        const group = blankGroup(template, entry.id, slot.key, slot.label);
        group.children = group.children.filter(
          (child) => !option.fields.some((item) => item.key === child.key),
        );
        group.children.push(...option.fields.map(cloneContent));
        add(option.origin, group, option.picked, initial.has(option));
      }
    }
  }
  return result;
}

// A fact context containing conflicting roles or dates needs an explicit decision in the editor.
function ambiguous(fields: ContentLeaf[], definition: EntryDefinition) {
  const singles = new Set<string>();
  for (const field of fields) {
    if (definition.fields.find((item) => item.key === field.key)?.repeat) continue;
    if (singles.has(field.key)) return true;
    singles.add(field.key);
  }
  return false;
}

/** Keep extra accomplishments available for review without filling the first draft with them. */
export function draftOmissions(choices: DraftChoice[]) {
  const omitted = new Set<string>();
  for (const { node, included } of choices) {
    if (!included) omitted.add(node.id);
    if (node.kind !== "group") continue;
    let bullets = 0;
    for (const child of node.children)
      if (filled(child) && child.value.kind === "bullet" && ++bullets > 4) omitted.add(child.id);
  }
  return omitted;
}

export function applyDraftChoices(
  resume: Resume,
  choices: DraftChoice[],
  omitted: ReadonlySet<string> = draftOmissions(choices),
): Resume {
  const sections = resume.sections.map((section) => {
    if (section.kind !== "group") return section;
    const incoming = choices
      .filter((option) => option.sectionId === section.id && !omitted.has(option.node.id))
      .map((option) => option.node);
    if (!incoming.length) return section;
    const existing = new Set(section.children.filter(hasValue).map((child) => child.key));
    const additions = (section.key === "summary" ? incoming.slice(0, 1) : incoming)
      .filter((child) => !existing.has(child.key))
      .map((child) =>
        omitted.size && child.kind === "group"
          ? { ...child, children: child.children.filter((item) => !omitted.has(item.id)) }
          : child,
      );
    const replaced = new Set(additions.map((child) => child.key));
    return {
      ...section,
      children: [...section.children.filter((child) => !replaced.has(child.key)), ...additions],
    };
  });
  return { ...resume, sections };
}
