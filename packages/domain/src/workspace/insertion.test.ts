import { expect, it } from "vitest";
import { blankResume, cloneContent, findContent } from "./content";
import { factsForInsertion, insertionTargets, planInsertion } from "./insertion";
import { type CandidateFact, type ContentGroup, type ContentNode, plainRichText } from "./model";
import { valueSpans } from "./resolve";
import { standardTemplate } from "./starter";
import { libraryAlternatives } from "./suggestions";
import { parseResume } from "./validation";

function fixture() {
  const resume = blankResume(standardTemplate(), "template", 1);
  const section = (key: string) => {
    const node = resume.sections.find((node) => node.key === key);
    if (node?.kind !== "group") throw Error("Missing section");
    return node;
  };
  return { resume, section };
}

function textFact(key: string, value: string, contextId: string | null = null): CandidateFact {
  return {
    id: crypto.randomUUID(),
    key,
    label: key,
    contextId,
    sourceId: null,
    value: { kind: "text", value: plainRichText(value) },
  };
}

function groupOf(node: ContentNode | undefined): ContentGroup {
  if (node?.kind !== "group") throw Error("Expected group");
  return node;
}

it("finds a saved summary from its section or text field without suggesting duplicate values", () => {
  const { resume, section } = fixture();
  const summary = section("summary");
  const current = summary.children[0];
  if (current?.kind !== "field") throw Error("Missing summary");
  current.value = { kind: "text", value: plainRichText("Prior summary") };
  const replacement = {
    ...current,
    id: "incoming",
    value: { kind: "text" as const, value: plainRichText("Saved summary") },
    factIds: ["profile"],
  };
  const saved = (name: string, content: ContentNode) => ({ version: 1 as const, name, content });
  const template = resume.template.document;
  const items = libraryAlternatives(current, template, [
    saved("Current", cloneContent(summary)),
    saved("Section", { ...summary, children: [replacement] }),
    saved("Duplicate", cloneContent(replacement)),
    saved("Different key", { ...replacement, key: "role" }),
    saved("Several values", { ...summary, children: [current, replacement] }),
  ]);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    title: "Section",
    replacement: { ...replacement, id: current.id },
  });
  const fromField = [saved("Text only", replacement)];
  expect(libraryAlternatives(summary, template, fromField)[0]?.replacement).toMatchObject({
    id: summary.id,
    children: [items[0]?.replacement],
  });
  expect(libraryAlternatives(section("contact"), template, fromField)).toEqual([]);
});

it("retains the previous summary and lets the user put it back without duplicating IDs", () => {
  const { resume, section } = fixture();
  const original = section("summary").children[0];
  if (original?.kind !== "field") throw Error("Missing summary");
  original.value = { kind: "text", value: plainRichText("Prior summary") };
  const source = factsForInsertion([textFact("summary", "Current summary")], []);
  const { suggested } = insertionTargets(resume, source);
  if (!suggested) throw Error("Expected a matching section");
  const { next, replaced, incoming } = planInsertion(resume, source, suggested, {});
  expect(parseResume(next).unused).toEqual([original]);
  expect(replaced).toEqual([original]);
  expect(findContent(next.sections, original.id)).toBeUndefined();
  const recover = { node: original, unusedId: original.id };
  const target = insertionTargets(next, recover).suggested;
  if (!target) throw Error("Missing destination");
  const restored = parseResume(planInsertion(next, recover, target, {}).next);
  expect(restored.unused).toEqual(incoming);
  expect(findContent(restored.sections, original.id)).toEqual(original);
});

it("keeps matching job histories separate when facts share an employer", () => {
  const { resume, section } = fixture();
  const source = factsForInsertion(
    [
      textFact("employer", "Northstar", "one"),
      textFact("employer", "Northstar", "two"),
      textFact("role", "Engineer", "one"),
      textFact("role", "Designer", "two"),
      textFact("note", "Unmatched", "one"),
    ],
    [],
  );
  const { suggested } = insertionTargets(resume, source);
  if (!suggested) throw Error("Expected a matching section");
  expect(suggested.group).toBe(section("experiences"));
  const { next, incoming } = planInsertion(resume, source, suggested, {});
  expect(parseResume(next).unused).toEqual([expect.objectContaining({ key: "note" })]);
  expect(
    incoming.map((node) => {
      const role = groupOf(node).children.find((child) => child.key === "role");
      return role?.kind === "field" && valueSpans(role.value)[0]?.text;
    }),
  ).toEqual(["Engineer", "Designer"]);
  const copy = { node: cloneContent(groupOf(incoming[0])) };
  const target = insertionTargets(next, copy).suggested;
  if (!target) throw Error("Missing entry destination");
  const skipped = planInsertion(next, copy, target, {});
  expect(skipped.next).toBe(next);
  expect(skipped.duplicates).toEqual([incoming[0]]);
  const updated = parseResume(planInsertion(next, copy, target, {}, true).next);
  expect(groupOf(updated.sections[2]).children).toHaveLength(3);
});

it("uses an explicit destination and mapping, preserving typed values and skipped fields", () => {
  const { resume, section } = fixture();
  const source = factsForInsertion(
    [textFact("description", "Hello"), textFact("summary", "Skip this")],
    [],
  );
  const { targets } = insertionTargets(resume, source);
  const target = targets.find(({ group }) => group === section("contact"));
  if (!target?.nodes[0]) throw Error("Expected selectable destination");
  const plan = planInsertion(resume, source, target, { [target.nodes[0].id]: "name" });
  expect(parseResume(plan.next).unused).toEqual([expect.objectContaining({ key: "summary" })]);
  expect(plan.incoming).toEqual([expect.objectContaining({ key: "name" })]);
  expect(plan.replaced).toEqual([]);
});

it("matches a lone fact to an existing entry only when its context identifies one role", () => {
  const { resume, section } = fixture();
  const employer = textFact("employer", "Juniper", "ctx");
  const role = textFact("role", "Designer", "ctx");
  const other = textFact("role", "Engineer", "ctx-2");
  const source = factsForInsertion([employer, other], []);
  const target = insertionTargets(resume, source, section("contact").id).suggested;
  if (!target) throw Error("Missing target");
  const { next, incoming } = planInsertion(resume, source, target, {});
  const single = factsForInsertion([role], [], [employer, other, role]);
  expect(insertionTargets(next, single).suggested?.group).toBe(incoming[0]);
  expect(insertionTargets(next, single, incoming[1]?.id).suggested?.group).toBe(incoming[1]);
  const multiple = factsForInsertion([role, other], []);
  expect(insertionTargets(next, multiple, incoming[0]?.id).suggested?.group.key).toBe(
    "experiences",
  );
});
