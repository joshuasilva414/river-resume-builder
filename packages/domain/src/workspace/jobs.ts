import { z } from "zod";
import { fingerprint } from "../core";
import { identitySchema, safeLinkSchema } from "./model";

export const jobTargetInputSchema = z.object({
  id: identitySchema,
  revision: z.number().int().nonnegative(),
  idempotencyKey: z.string().min(1).max(128),
  details: z.object({
    role: z.string().trim().min(1).max(200),
    company: z.string().trim().min(1).max(200),
    location: z.string().max(200),
  }),
  description: z.string().trim().min(1).max(200000),
  url: safeLinkSchema.nullable(),
  factIds: z
    .array(identitySchema)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, "Select each fact once."),
  archived: z.boolean(),
});
export type JobTargetInput = z.infer<typeof jobTargetInputSchema>;

export const jobMatchRequestSchema = z.object({
  jobId: identitySchema,
  inputKey: z.string().regex(/^[a-f0-9]{64}$/),
  idempotencyKey: z.string().min(1).max(128),
});
export const jobRefinementLimit = 30;
export const jobMatchesSchema = z.object({
  matches: z
    .array(z.object({ factId: identitySchema, reason: z.string().min(1).max(1000) }))
    .max(jobRefinementLimit),
});
export type JobMatches = z.infer<typeof jobMatchesSchema>;
/** Match results belong to this posting and these fact revisions, not later edits. */
export function jobMatchInputKey(
  job: { id: string; role: string; description: string },
  facts: readonly { id: string; revision: number }[],
) {
  const revisions = facts.map(({ id, revision }) => [id, revision] as const);
  revisions.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return fingerprint(JSON.stringify([job.id, job.role, job.description, revisions]));
}
