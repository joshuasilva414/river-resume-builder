import { expect, it } from "vitest";
import { blankResume, contentFromFacts } from "./content";
import { applyDraftChoices, draftOmissions, suggestDraft } from "./draft";
import { type CandidateFact, type ContentGroup, plainRichText, type Resume } from "./model";
import { resolveDocument } from "./resolve";
import { standardTemplate } from "./starter";
import { parseResume } from "./validation";

function fact(contextId: string, key: string, text: string): CandidateFact {
  return {
    id: crypto.randomUUID(),
    contextId,
    key,
    label: key,
    sourceId: null,
    value:
      key === "skills"
        ? { kind: "skill", value: text }
        : { kind: key === "highlights" ? "bullet" : "text", value: plainRichText(text) },
  };
}

function section(resume: Resume, key: string): ContentGroup {
  const node = resume.sections.find((item) => item.key === key);
  if (node?.kind !== "group") throw Error("Missing fixture section");
  return node;
}

it("recognizes a library copy with different bullets and keeps independent roles at one company separate", () => {
  const resume = blankResume(standardTemplate(), "template", 1);
  const designer = [fact("design", "employer", "Studio"), fact("design", "role", "Designer")];
  const library = contentFromFacts(designer, "Portfolio");
  const choices = suggestDraft(resume, {
    library: [{ version: 1, name: "Design", content: library }],
    facts: [
      ...designer,
      fact("design", "highlights", "Met customers."),
      fact("engineering", "employer", "Studio"),
      fact("engineering", "role", "Engineer"),
      fact("ambiguous", "employer", "Studio"),
      fact("ambiguous", "role", "Principal"),
      fact("ambiguous", "role", "Associate"),
    ],
    contexts: ["design", "engineering", "ambiguous"].map((id) => ({
      id,
      label: "Studio",
      kind: "employment",
    })),
    picks: [],
  });
  expect(choices).toHaveLength(2);
  const next = parseResume(applyDraftChoices(resume, choices));
  expect(section(next, "experiences").children).toHaveLength(2);
  expect(resolveDocument(next).expectedText).toEqual(
    expect.arrayContaining(["Designer", "Engineer"]),
  );
  expect(section(resume, "experiences").children).toHaveLength(0);
  expect(section(next, "experiences").children[0]?.id).not.toBe(library.id);
});

it("protects populated fields and excludes an incompatible profile and unchecked items", () => {
  const resume = blankResume(standardTemplate(), "template", 1);
  const current = section(resume, "contact").children.find((item) => item.key === "name");
  if (current?.kind !== "field") throw Error("Missing name");
  current.value = { kind: "text", value: plainRichText("Alex") };
  const facts = [
    fact("wrong", "name", "Sam"),
    fact("wrong", "phone", "111"),
    fact("wrong", "location", "Portland"),
    fact("mine", "name", "Alex"),
    fact("mine", "phone", "222"),
    fact("skills", "skills", "Rust"),
    fact("skills", "skills", "React"),
    fact("skills", "skills", "REACT"),
  ];
  const choices = suggestDraft(resume, {
    library: [],
    facts,
    contexts: ["mine", "wrong", "skills"].map((id) => ({ id, label: id, kind: "profile" })),
    picks: facts.filter((item) => item.value.value === "React").map((item) => item.id),
  });
  expect(choices).toHaveLength(3);
  expect(choices[1]).toMatchObject({ picked: true, node: { value: { value: "React" } } });
  const next = parseResume(applyDraftChoices(resume, choices.slice(0, 2)));
  const printed = resolveDocument(next).expectedText;
  expect(printed).toEqual(expect.arrayContaining(["Alex", "222", "React"]));
  expect(printed.join(" ")).not.toMatch(/Sam|111|Portland|Rust|REACT/);
  expect(section(next, "contact").children.find((item) => item.key === "name")).toEqual(current);
});

it("prioritizes job picks and lets the author substitute a lower-ranked accomplishment", () => {
  const resume = blankResume(standardTemplate(), "template", 1);
  const picked = fact("work", "highlights", "Built the data pipeline.");
  const choices = suggestDraft(resume, {
    library: [],
    contexts: [{ id: "work", kind: "employment", label: "Studio" }],
    picks: [picked.id],
    facts: [
      fact("work", "employer", "Studio"),
      fact("work", "role", "Engineer"),
      ...["One", "Two", "Three", "Four", "Five"].map((text) => fact("work", "highlights", text)),
      picked,
    ],
  });
  const group = choices[0]?.node;
  if (group?.kind !== "group") throw Error("Missing entry");
  const bullet = group.children.find((item) => item.key === "highlights");
  if (!bullet) throw Error("Missing highlight");
  expect(bullet).toMatchObject({ factIds: [picked.id] });
  const original = resolveDocument(applyDraftChoices(resume, choices)).expectedText;
  expect(original).toContain("• Built the data pipeline.");
  expect(original).not.toContain("• Five");
  const omitted = draftOmissions(choices);
  omitted.add(bullet.id);
  const last = group.children.at(-1);
  if (!last) throw Error("Missing last accomplishment");
  omitted.delete(last.id);
  const next = resolveDocument(applyDraftChoices(resume, choices, omitted)).expectedText;
  expect(next).toContain("• Five");
  expect(next).not.toContain("• Built the data pipeline.");
  expect(next.filter((text) => text.startsWith("• "))).toHaveLength(4);
});

it("chooses one summary and allows individual contact details to be withheld", () => {
  const resume = blankResume(standardTemplate(), "template", 1);
  const facts = [
    fact("me", "name", "Alex"),
    fact("me", "phone", "222"),
    fact("me", "summary", "Engineer"),
    fact("me", "summary", "Designer"),
  ];
  const choices = suggestDraft(resume, {
    library: [],
    contexts: [{ id: "me", kind: "profile", label: "Alex" }],
    facts,
    picks: [],
  });
  const first = resolveDocument(applyDraftChoices(resume, choices)).expectedText;
  expect(first).toEqual(expect.arrayContaining(["Alex", "222", "Engineer"]));
  expect(first).not.toContain("Designer");
  const omitted = new Set(
    choices
      .filter(({ node, included }) => node.key === "phone" || (node.key === "summary" && included))
      .map(({ node }) => node.id),
  );
  const next = resolveDocument(
    parseResume(applyDraftChoices(resume, choices, omitted)),
  ).expectedText;
  expect(next).toEqual(expect.arrayContaining(["Alex", "Designer"]));
  expect(next).not.toContain("222");
  expect(next).not.toContain("Engineer");
});
