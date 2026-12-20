import { expect, it } from "vitest";
import { createJobFactRanker } from "./job-ranking";
import { jobMatchInputKey, jobMatchRequestSchema } from "./jobs";
import type { CandidateFact } from "./model";

function skill(value: string, id = value): CandidateFact {
  return {
    id,
    label: "Skill",
    key: "skills",
    contextId: null,
    sourceId: null,
    value: { kind: "skill", value },
  };
}
function bullet(text: string): CandidateFact {
  return { ...skill(text), label: "Accomplishment", value: { kind: "bullet", value: [{ text }] } };
}

it("ranks required skills over preferences in a flattened posting and ignores boilerplate", () => {
  const rank = createJobFactRanker([
    skill("Python"),
    skill("React"),
    skill("C++"),
    skill("Docker"),
    bullet("Improved time to first edit by 25%"),
  ]);
  const results = rank({
    role: "",
    description:
      "About us React Responsibilities Build real-time tools Minimum Qualifications C++ The following skills will be considered a plus: Python Benefits & Perks Docker 25",
  });
  expect(results.filter((row) => row.score).map((row) => row.reasons)).toEqual([
    ["Required · C++"],
    ["Preferred · Python"],
  ]);
  expect(rank({ role: "React.js developer", description: "" })[0]?.reasons).toEqual([
    "Role · React.js",
  ]);
});

it("recognizes technical punctuation, short terms, aliases and inflections without conflating languages", () => {
  const rank = createJobFactRanker(
    [
      "C",
      "C++",
      "C#",
      "CI/CD",
      "RF",
      "Postgres",
      "React",
      "FRANÇAIS",
      "test",
      "optimized",
      "Go",
      "Node.js",
    ].map((word) => skill(word)),
  );
  const results = rank({
    role: "",
    description:
      "Required: C/C++, C#, RF, CI/CD, PostgreSQL, React.js, français, testing, optimizing, Node.js.",
  });
  expect(results.filter((row) => row.score).map((row) => row.fact.id)).toEqual([
    "C",
    "C#",
    "C++",
    "CI/CD",
    "FRANÇAIS",
    "Node.js",
    "Postgres",
    "RF",
    "React",
    "optimized",
    "test",
  ]);
  expect(
    rank({ role: "", description: "C++ and C++" })
      .filter((row) => row.score)
      .map((row) => row.reasons),
  ).toEqual([["Posting · C++"]]);
});

it("prefers demonstrated experience and keeps each duplicate available under a stable representative", () => {
  const bank = [
    skill("Python", "b"),
    skill(" python ", "a"),
    bullet("Built Python services for customers"),
  ];
  const posting = { role: "", description: "Requirements: Python" };
  const results = createJobFactRanker(bank)(posting);
  expect(results).toHaveLength(2);
  expect(results[0]?.fact.value).toContain("Built");
  expect(results[1]).toMatchObject({ fact: { id: "a" }, duplicates: [{ id: "b" }] });
  expect(createJobFactRanker(bank.toReversed())(posting)).toEqual(results);
});

it("binds refinement to the role, description and fact revisions with a bounded request key", async () => {
  const job = { id: "job", role: "Engineer", description: "a".repeat(150000) };
  const bank = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), revision: 1 }));
  const inputKey = await jobMatchInputKey(job, bank);
  expect(
    jobMatchRequestSchema.safeParse({ jobId: job.id, inputKey, idempotencyKey: "retry" }).success,
  ).toBe(true);
  expect(await jobMatchInputKey(job, bank.toReversed())).toBe(inputKey);
  expect(await jobMatchInputKey({ ...job, role: "Designer" }, bank)).not.toBe(inputKey);
  expect(await jobMatchInputKey({ ...job, description: "new" }, bank)).not.toBe(inputKey);
  expect(await jobMatchInputKey(job, bank.with(0, { id: "0", revision: 2 }))).not.toBe(inputKey);
});

it("keeps different metrics selectable while surfacing distinct examples first", () => {
  const rank = createJobFactRanker([
    bullet("Reduced SQL latency by 30%"),
    bullet("Reduced SQL latency by 40%"),
    skill("SQL"),
  ]);
  const matches = rank({ role: "", description: "Required: SQL latency" });
  expect(matches.map((m) => m.fact.value)).toEqual([
    "Reduced SQL latency by 30%",
    "SQL",
    "Reduced SQL latency by 40%",
  ]);
});
