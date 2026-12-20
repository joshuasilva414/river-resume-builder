import {
  type RecordKind,
  type SaveRecord,
  valueSpans,
  type WorkspacePayload,
} from "@river/domain/workspace";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import {
  getDocumentSummaries,
  getWorkspaceRecord,
  getWorkspaceRecords,
  removeWorkspaceRecord,
  saveWorkspaceRecord,
} from "~/server/workspace";
import { getSelectedJobFactIds } from "~/server/workspace-analysis-functions";
export function useDocuments(kind: "resume" | "template", enabled = true) {
  return useQuery({
    queryKey: ["workspace", kind, "list", "summaries"],
    enabled,
    queryFn: async () => {
      const result = await getDocumentSummaries({ data: kind });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
}

export async function loadTemplate(id: string) {
  const result = await getWorkspaceRecord({ data: { kind: "template", id } });
  if (!result.ok) throw Error(result.error.title);
  if (result.value.kind !== "template") throw Error("Choose an available template.");
  return result.value;
}

type LibraryKind = "fact" | "context" | "content";
type LibraryRow = Extract<WorkspacePayload, { kind: LibraryKind }> & {
  id: string;
  revision: number;
};

export function useRecords<K extends LibraryKind>(kind: K, enabled = true) {
  return useQuery({
    queryKey: ["workspace", kind],
    enabled,
    queryFn: async () => {
      const result = await getWorkspaceRecords({ data: kind });
      if (!result.ok) throw Error(result.error.title);
      return result.value.filter(
        (row): row is Extract<LibraryRow, { kind: K }> => row.kind === kind,
      );
    },
  });
}

export function useJobPicks(jobId?: string) {
  return useQuery({
    queryKey: ["workspace", "job-facts", jobId],
    enabled: !!jobId,
    queryFn: async () => {
      if (!jobId) return [];
      const result = await getSelectedJobFactIds({ data: jobId });
      if (!result.ok) throw Error(result.error.title);
      return result.value;
    },
  });
}

export function useFactIndex(enabled = true) {
  const facts = useRecords("fact", enabled);
  const index = useMemo(
    () =>
      (facts.data ?? []).map((row) => {
        const value = valueSpans(row.data.value)
          .map((span) => span.text)
          .join("");
        return { row, value, text: `${row.data.label} ${value}`.toLowerCase() };
      }),
    [facts.data],
  );
  return { facts, index };
}

export function useRecordCommands() {
  const client = useQueryClient();
  const retries = useRef(new Map<string, string>());
  async function syncList(
    kind: RecordKind,
    id: string,
    revision: number,
    payload?: WorkspacePayload,
  ) {
    const queryKey = ["workspace", kind];
    if (kind !== "fact" && kind !== "context" && kind !== "content")
      return client.invalidateQueries({ queryKey });
    if (!client.getQueryData(queryKey)) return client.invalidateQueries({ queryKey });

    // A background read started before the write may still contain the old revision.
    await client.cancelQueries({ queryKey, exact: true });
    client.setQueryData<LibraryRow[]>(queryKey, (rows) => {
      if (!rows) return;
      const current = rows.find((row) => row.id === id);
      if (current && current.revision >= revision) return rows;
      const rest = rows.filter((row) => row.id !== id);
      if (!payload || payload.kind !== kind) return rest;
      return [{ ...payload, id, revision }, ...rest];
    });
    // Pick up changes from other sessions on focus or remount.
    return client.invalidateQueries({ queryKey, refetchType: "none" });
  }

  const save = useMutation({
    mutationFn: async (input: SaveRecord) => {
      const identity = JSON.stringify({
        id: input.id,
        revision: input.revision,
        payload: input.payload,
      });
      const idempotencyKey = retries.current.get(identity) ?? input.idempotencyKey;
      retries.current.set(identity, idempotencyKey);
      const result = await saveWorkspaceRecord({ data: { ...input, idempotencyKey } });
      if (!result.ok) throw Error(result.error.title);
      retries.current.delete(identity);
      return result.value;
    },
    onSuccess: ({ id, revision }, { payload }) => syncList(payload.kind, id, revision, payload),
  });
  const remove = useMutation({
    mutationFn: async (input: { id: string; revision: number; kind: RecordKind }) => {
      const identity = `delete:${input.kind}:${input.id}:${input.revision}`;
      const idempotencyKey = retries.current.get(identity) ?? crypto.randomUUID();
      retries.current.set(identity, idempotencyKey);
      const result = await removeWorkspaceRecord({
        data: { ...input, idempotencyKey },
      });
      if (!result.ok) throw Error(result.error.title);
      retries.current.delete(identity);
      return result.value;
    },
    onSuccess: async ({ id, revision }, input) => {
      await Promise.all([
        syncList(input.kind, id, revision),
        client.invalidateQueries({ queryKey: ["workspace-trash"] }),
      ]);
    },
  });
  return { save, remove };
}
