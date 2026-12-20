import { env } from "cloudflare:workers";
import { createRepository, schema } from "@river/db";
import { defaultWorkspacePreferences, newId, type Principal } from "@river/domain";
import { type CandidateFact, type JobTargetInput, jobMatchInputKey } from "@river/domain/workspace";
import { Effect, Layer } from "effect";
import { expect, it, vi } from "vitest";
import { encryptAiKey } from "../src/server/ai-credentials";
import { generateAiProposal } from "../src/server/ai-provider";
import { Actor, Store } from "../src/server/services";
import { refinementContext, suggestJobFacts } from "../src/server/workspace-job-matching";

vi.mock("../src/server/ai-provider", () => ({ generateAiProposal: vi.fn() }));

async function fixture() {
  const repository = createRepository(env.DB),
    id = newId();
  const actor: Principal = { kind: "owner", id, ownerId: id };
  await repository.db.insert(schema.user).values({
    id,
    email: `${id}@test.invalid`,
    name: "Job fixture",
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const factId = newId();
  await repository.saveWorkspaceRecord(actor, {
    id: factId,
    revision: 0,
    idempotencyKey: newId(),
    payload: {
      kind: "fact",
      data: {
        id: factId,
        key: "skill",
        label: "Skill",
        value: { kind: "skill", value: "TypeScript" },
        contextId: null,
        sourceId: null,
      },
    },
  });
  const job: JobTargetInput = {
    id: newId(),
    revision: 0,
    idempotencyKey: newId(),
    details: { role: "Engineer", company: "Fictional", location: "Remote" },
    description: "Build accessible TypeScript products.",
    url: null,
    factIds: [factId],
    archived: false,
  };
  return { repository, actor, factId, job };
}
it("saves scoped fact selections with posting snapshots, replay and revision protection", async () => {
  const { repository, actor, job, factId } = await fixture(),
    other = await fixture();
  const saved = await repository.saveWorkspaceJob(actor, job);
  expect(await repository.saveWorkspaceJob(actor, job)).toEqual(saved);
  expect(await repository.selectedJobFactIds(actor.ownerId, job.id)).toEqual([factId]);
  expect(await repository.selectedJobFactIds(other.actor.ownerId, job.id)).toEqual([]);
  expect(await repository.getWorkspaceJob(actor.ownerId, job.id)).toMatchObject({
    factIds: [factId],
    description: job.description,
    snapshots: [{ text: job.description }],
  });
  await expect(repository.getWorkspaceJob(other.actor.ownerId, job.id)).rejects.toMatchObject({
    code: "NotFound",
  });
  await expect(
    repository.saveWorkspaceJob(actor, { ...job, idempotencyKey: newId() }),
  ).rejects.toMatchObject({ code: "Conflict" });
  await expect(
    repository.saveWorkspaceJob(actor, {
      ...job,
      revision: 1,
      idempotencyKey: newId(),
      factIds: [other.factId],
    }),
  ).rejects.toMatchObject({ code: "Conflict" });
  await expect(
    repository.saveWorkspaceJob(
      { kind: "agent", id: newId(), ownerId: actor.ownerId, scopes: ["jobs:read"] },
      { ...job, revision: 1, idempotencyKey: newId() },
    ),
  ).rejects.toMatchObject({ code: "Forbidden" });
  await repository.saveWorkspaceJob(actor, {
    ...job,
    revision: 1,
    idempotencyKey: newId(),
    description: "Changed posting",
    factIds: [],
  });
  const after = await repository.getWorkspaceJob(actor.ownerId, job.id);
  expect(after.snapshots).toHaveLength(2);
  expect(after.factIds).toEqual([]);
  expect(await repository.selectedJobFactIds(actor.ownerId, job.id)).toEqual([]);
  expect(await repository.getWorkspaceRecord(actor.ownerId, factId)).toMatchObject({
    data: { value: { value: "TypeScript" } },
  });
});
it("rejects stale job matching inputs before AI and keeps manual selection available without a configured provider", async () => {
  const { repository, actor, job } = await fixture();
  await repository.saveWorkspaceJob(actor, job);
  const inputKey = await jobMatchInputKey(
    { id: job.id, role: job.details.role, description: job.description },
    await repository.listWorkspaceRecords(actor.ownerId, "fact"),
  );
  const run = (key: string) =>
    Effect.runPromise(
      suggestJobFacts(env, { jobId: job.id, inputKey: key, idempotencyKey: newId() }).pipe(
        Effect.provide(Layer.merge(Layer.succeed(Actor, actor), Layer.succeed(Store, repository))),
      ),
    );
  await expect(run("stale")).rejects.toThrow(/changed/);
  await expect(run(inputKey)).rejects.toThrow(/AI connection/);
  expect(await repository.listWorkspaceRuns(actor.ownerId, job.id)).toEqual([]);
  expect(await repository.getWorkspaceJob(actor.ownerId, job.id)).toMatchObject({
    factIds: job.factIds,
  });
});
it("restores facts only after their context and prevents stale or foreign restores", async () => {
  const { repository, actor, factId } = await fixture(),
    other = await fixture(),
    contextId = newId();
  await repository.saveWorkspaceRecord(actor, {
    id: contextId,
    revision: 0,
    idempotencyKey: newId(),
    payload: { kind: "context", data: { id: contextId, kind: "profile", label: "Profile" } },
  });
  const fact = await repository.getWorkspaceRecord(actor.ownerId, factId);
  if (fact.kind !== "fact") throw Error("fixture");
  await repository.saveWorkspaceRecord(actor, {
    id: factId,
    revision: 1,
    idempotencyKey: newId(),
    payload: { kind: "fact", data: { ...fact.data, contextId } },
  });
  await repository.deleteWorkspaceRecord(actor, {
    id: factId,
    revision: 2,
    idempotencyKey: newId(),
  });
  await repository.deleteWorkspaceRecord(actor, {
    id: contextId,
    revision: 1,
    idempotencyKey: newId(),
  });
  await expect(
    repository.restoreWorkspaceRecord(actor, { id: factId, revision: 3, idempotencyKey: newId() }),
  ).rejects.toMatchObject({ code: "Conflict" });
  await expect(
    repository.restoreWorkspaceRecord(other.actor, {
      id: contextId,
      revision: 2,
      idempotencyKey: newId(),
    }),
  ).rejects.toMatchObject({ code: "NotFound" });
  await repository.restoreWorkspaceRecord(actor, {
    id: contextId,
    revision: 2,
    idempotencyKey: newId(),
  });
  await expect(
    repository.restoreWorkspaceRecord(actor, { id: factId, revision: 2, idempotencyKey: newId() }),
  ).rejects.toMatchObject({ code: "Conflict" });
  await repository.restoreWorkspaceRecord(actor, {
    id: factId,
    revision: 3,
    idempotencyKey: newId(),
  });
  expect(await repository.getWorkspaceRecord(actor.ownerId, factId)).toMatchObject({
    revision: 4,
    data: { contextId },
  });
});

it("refines a bounded shortlist from a large bank and reports empty and oversized inputs separately", () => {
  const posting = { role: "Engineer", description: "Required: Python, Docker" };
  const skill = (id: string, value: string): CandidateFact => ({
    id,
    key: "skill",
    label: "Skill",
    sourceId: null,
    contextId: null,
    value: { kind: "skill", value },
  });
  const bank = Array.from({ length: 1500 }, (_, i) => skill(String(i), "Python"));
  const context = refinementContext(posting, [
    ...bank,
    skill("other", "Rust"),
    skill("docker", "Docker"),
  ]);
  expect(context.facts.map((row) => row.id)).toEqual(["0", "docker"]);
  const many = Array.from({ length: 60 }, (_, i) => skill(String(i), `Python project ${i}`));
  expect(refinementContext(posting, many).facts).toHaveLength(30);
  const long = { ...posting, description: posting.description + " ".repeat(119800) };
  expect(
    refinementContext(long, [
      skill("too-long", `Docker Python ${"x".repeat(500)}`),
      skill("short", "Python"),
    ]).facts.map((row) => row.id),
  ).toEqual(["short"]);
  expect(() => refinementContext(posting, [])).toThrow(/Add a fact/);
  expect(() => refinementContext({ ...posting, description: "x".repeat(120000) }, bank)).toThrow(
    /posting is too long/,
  );
});

it("replays explicit refinement without another inference and rejects facts outside the shortlist", async () => {
  const { repository, actor, job, factId } = await fixture();
  await repository.saveWorkspaceJob(actor, { ...job, factIds: [] });
  const otherId = newId();
  await repository.saveWorkspaceRecord(actor, {
    id: otherId,
    revision: 0,
    idempotencyKey: newId(),
    payload: {
      kind: "fact",
      data: {
        id: otherId,
        key: "skill",
        label: "Skill",
        sourceId: null,
        contextId: null,
        value: { kind: "skill", value: "Unrelated" },
      },
    },
  });
  const key = "a1".repeat(32);
  const binding = { id: newId(), revision: 0, provider: "openai" as const };
  const encryptedKey = await encryptAiKey(key, actor.id, binding, "synthetic-key");
  await repository.saveAiConnection(
    actor,
    { ...binding, revision: null, idempotencyKey: newId() },
    { encryptedKey, keySuffix: "-key", fingerprint: "test" },
  );
  await repository.saveWorkspacePreferences(actor, {
    revision: 0,
    idempotencyKey: newId(),
    preferences: {
      ...defaultWorkspacePreferences,
      defaultAi: { connectionId: binding.id, model: "test" },
    },
  });
  const inputKey = await jobMatchInputKey(
    { id: job.id, role: job.details.role, description: job.description },
    await repository.listWorkspaceRecords(actor.ownerId, "fact"),
  );
  const run = (idempotencyKey: string) =>
    Effect.runPromise(
      suggestJobFacts(
        { ...env, AI_CREDENTIAL_ENCRYPTION_KEY: key },
        { jobId: job.id, inputKey, idempotencyKey },
      ).pipe(
        Effect.provide(Layer.merge(Layer.succeed(Actor, actor), Layer.succeed(Store, repository))),
      ),
    );
  const proposal = { matches: [{ factId, reason: "Uses TypeScript" }] };
  const provider = vi.mocked(generateAiProposal);
  provider
    .mockResolvedValueOnce(proposal)
    .mockResolvedValueOnce({ matches: [{ factId: otherId, reason: "invalid" }] });
  const retry = newId();
  await expect(run(retry)).resolves.toMatchObject(proposal);
  await expect(run(retry)).resolves.toMatchObject(proposal);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(provider.mock.calls[0]?.[1]).toMatchObject({
    facts: [{ id: factId, value: "TypeScript" }],
  });
  await expect(run(newId())).rejects.toThrow(/unavailable or duplicate/);
  expect(await repository.selectedJobFactIds(actor.ownerId, job.id)).toEqual([]);
});
