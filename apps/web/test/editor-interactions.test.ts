import {
  blankResume,
  type CandidateFact,
  type ContentNode,
  contentFromFacts,
  mapContent,
  plainRichText,
  renderingFixture,
  resolveDocument,
  standardTemplate,
} from "@river/domain/workspace";
import { expect, it } from "vitest";
import { documentDropAtPoint } from "../src/components/visual-editor/drag";
import { factCopyInput, factCopyPlan } from "../src/components/visual-editor/fact-copy";
import { pastedItems } from "../src/components/visual-editor/list-edit";
import {
  firstPdfMismatch,
  pdfSelectionIndex,
  pdfSelectionTarget,
  printedField,
} from "../src/components/visual-editor/pdf/selection";
import { createDocumentProjector } from "../src/components/visual-editor/projection";

it("locates the selected words on the correct PDF page, including repeated text and normalized characters", () => {
  const resume = renderingFixture(2);
  const entry = resume.sections.find((item) => item.key === "experiences");
  const second = entry?.kind === "group" ? entry.children[1] : undefined;
  if (second?.kind !== "group") throw Error("Missing fixture");
  const bullet = second.children.find((node) => node.key === "highlights");
  if (bullet?.kind !== "field") throw Error("Missing bullet");
  const text = "Built accessible interfaces for cafés and community organizations. Project details";
  const printed = resolveDocument(resume).expectedText.join("\n");
  const cut = printed.lastIndexOf("Northstar Studio");
  const pages: [string, string] = [printed.slice(0, cut), printed.slice(cut)];
  const index = pdfSelectionIndex(resume, pages);
  expect(printedField(index, bullet.id)).toMatchObject({
    page: 2,
    text: expect.stringContaining("cafés"),
  });
  expect(printedField(index, "missing")).toBeUndefined();
  const before = pages[1].split("cafés")[0] ?? "";
  const from = text.indexOf("cafés");
  expect(pdfSelectionTarget(index, 2, before, "cafe\u0301s")).toEqual({
    id: bullet.id,
    label: bullet.label,
    caret: { from, to: from + 5 },
  });
  expect(pdfSelectionTarget(index, 2, before, "interfaces")).toBeUndefined();
  expect(pdfSelectionIndex(resume, pages.toReversed())).toBeNull();
  expect(firstPdfMismatch(resume, printed)).toBeUndefined();
  expect(firstPdfMismatch(resume, pages[0] + pages[1].replace("cafés", "caf?s"))).toMatchObject({
    id: bullet.id,
    caret: { from: from + 3, to: from + 4 },
  });
});

it("keeps contact field identities stable through the first keystroke, clearing, and undo", () => {
  const template = standardTemplate();
  const resume = blankResume(template, "template", 1);
  const contact = resume.sections[0];
  if (contact?.kind !== "group") throw Error("Missing contact");
  const phone = contact.children.find((child) => child.key === "phone");
  const location = contact.children.find((child) => child.key === "location");
  if (!phone || !location) throw Error("Missing contact fields");
  const project = createDocumentProjector(resume.template.document, "resume");
  function write(nodes: ContentNode[], id: string, text: string) {
    return mapContent(nodes, id, (node) =>
      node.kind === "field"
        ? { ...node, value: { kind: "text", value: plainRichText(text) } }
        : node,
    );
  }
  const initial = write(resume.sections, location.id, "Austin");
  const next = write(initial, phone.id, "5");
  const first = project(initial);
  const after = project(next);
  const undone = project(initial);
  const ids = (doc: typeof first) =>
    doc.content[0]?.content?.[1]?.content?.map((item) => item.attrs.view.id);
  expect(ids(first)).toContainEqual(expect.stringContaining(phone.id));
  expect(ids(first)).toEqual(ids(after));
  expect(after.content[1]).toBe(first.content[1]);
  expect(undone.content).toEqual(first.content);
  expect(resolveDocument({ ...resume, sections: initial }).expectedText).not.toContain(" · ");
  expect(resolveDocument({ ...resume, sections: next }).expectedText).toContain(" · ");
});

it("distinguishes list paste from line-wrapped prose and keeps punctuation in skills", () => {
  expect(pastedItems("bullet", "Long result\ncontinued below")).toBeNull();
  expect(pastedItems("bullet", "• Shipped a page\r\n• Improved speed")).toEqual([
    { kind: "bullet", value: [{ text: "Shipped a page" }] },
    { kind: "bullet", value: [{ text: "Improved speed" }] },
  ]);
  expect(pastedItems("skill", "C++, C#; .NET")?.map((item) => item.value)).toEqual([
    "C++",
    "C#",
    ".NET",
  ]);
});

it("keeps horizontal drops on the pointed row when skills wrap", () => {
  const rects = [
    { id: "one", left: 10, right: 90, top: 10, bottom: 30 },
    { id: "two", left: 100, right: 150, top: 10, bottom: 30 },
    { id: "three", left: 10, right: 70, top: 36, bottom: 56 },
  ];
  expect(documentDropAtPoint("two", rects, { x: 30, y: 46 }, true)).toMatchObject({
    id: "three",
    position: "before",
    top: 36,
  });
  expect(documentDropAtPoint("two", rects, { x: 94, y: 47 }, true)).toMatchObject({
    id: "three",
    position: "after",
    top: 36,
  });
  expect(documentDropAtPoint("two", rects, { x: 30, y: 90 }, true)).toBeNull();
});

it("saves one revised bullet under its original role and skips the unchanged values", () => {
  const role: CandidateFact = {
    id: "a",
    key: "role",
    label: "Role",
    contextId: "one",
    sourceId: null,
    value: { kind: "text", value: plainRichText("Engineer") },
  };
  const bullet: CandidateFact = {
    ...role,
    id: "b",
    key: "highlights",
    label: "Accomplishment",
    value: { kind: "bullet", value: plainRichText("Old text") },
  };
  const bank = [role, bullet];
  const group = contentFromFacts(bank, "Company");
  const selected = group.children[1];
  if (selected?.kind !== "field") throw Error("Missing fact");
  expect(factCopyPlan(group, undefined, bank).count).toBe(0);
  selected.value = { kind: "bullet", value: plainRichText("Revised text") };
  const input = factCopyInput(factCopyPlan(selected, group, bank).groups);
  expect(input.contexts).toHaveLength(0);
  expect(input.facts).toMatchObject([{ contextId: "one", value: selected.value }]);
  expect(bullet.value.value).toEqual([{ text: "Old text" }]);
});
