import { jobMatchRequestSchema, jobTargetInputSchema } from "@river/domain/workspace";
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "./env";
import { importJobPosting } from "./import-job";
import { attempt, execute } from "./services";
import { saveJobTarget, searchWorkspaceJobs } from "./workspace-job-commands";
import { suggestJobFacts } from "./workspace-job-matching";
export const previewJobPosting = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.string().trim().min(1).max(2048).parse(input))
  .handler(({ data }) =>
    execute(
      bindings(),
      getRequestHeaders(),
      attempt(() => importJobPosting(data)),
      "jobs:write",
    ),
  );

export const requestJobFactMatches = createServerFn({ method: "POST" })
  .validator((input: unknown) => jobMatchRequestSchema.parse(input))
  .handler(({ data }) =>
    execute(bindings(), getRequestHeaders(), suggestJobFacts(bindings(), data), "jobs:read"),
  );
export const listJobTargets = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z.object({ query: z.string().max(200), archived: z.boolean() }).parse(input),
  )
  .handler(({ data }) =>
    execute(
      bindings(),
      getRequestHeaders(),
      searchWorkspaceJobs(data.query, data.archived),
      "jobs:read",
    ),
  );
export const saveWorkspaceJob = createServerFn({ method: "POST" })
  .validator((input: unknown) => jobTargetInputSchema.parse(input))
  .handler(({ data }) =>
    execute(bindings(), getRequestHeaders(), saveJobTarget(data), "jobs:write"),
  );
