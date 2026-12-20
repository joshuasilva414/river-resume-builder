import {
  newIdentity,
  parseWorkspacePayload,
  type WorkspacePayload,
  type WorkspaceRecord,
} from "@river/domain/workspace";
import { useBlocker } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveWorkspaceRecord } from "~/server/workspace";

export type EditorPayload = Extract<WorkspacePayload, { kind: "template" | "resume" }>;
export type EditorRecord = Extract<WorkspaceRecord, { kind: "template" | "resume" }>;

export type HistoryGroup = string | { id: string };

function recordPayload(record: EditorRecord): EditorPayload {
  return record.kind === "resume"
    ? { kind: "resume", data: record.data }
    : { kind: "template", data: record.data };
}

/** A single command history owns document changes; Tiptap field transactions identify their target. */
export function useWorkspaceDraft(initial: EditorRecord, ownerId: string) {
  const [payload, setPayload] = useState(() => recordPayload(initial));
  const [revision, setRevision] = useState(initial.revision),
    [status, setStatus] = useState<"loading" | "saved" | "saving" | "unsaved" | "conflict">(
      "loading",
    ),
    [error, setError] = useState<string | null>(null),
    [storageError, setStorageError] = useState<string | null>(null);
  const [initialSnapshot] = useState(() => JSON.stringify(payload));
  const current = useRef(payload),
    currentJson = useRef(initialSnapshot),
    baseRevision = useRef(initial.revision),
    saved = useRef(initialSnapshot),
    recovery = useRef<string | null>(null),
    past = useRef<EditorPayload[]>([]),
    future = useRef<EditorPayload[]>([]),
    lastGroup = useRef<{ key: HistoryGroup; at: number }>({ key: "", at: 0 }),
    inflight = useRef<Promise<boolean> | null>(null),
    retry = useRef<{ serialized: string; revision: number; key: string } | null>(null),
    initialized = useRef(false);
  const storageKey = `river.workspace-draft.v1.${ownerId}.${initial.id}`;
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const stored: unknown = JSON.parse(raw);
        if (
          typeof stored !== "object" ||
          stored === null ||
          !("revision" in stored) ||
          !("payload" in stored) ||
          typeof stored.revision !== "number"
        )
          throw Error("Unsupported draft format");
        const parsed = parseWorkspacePayload(stored.payload);
        if (parsed.kind !== initial.kind) throw Error("Draft type changed");
        if (parsed.kind === "template" || parsed.kind === "resume") {
          recovery.current = raw;
          current.current = parsed;
          currentJson.current = JSON.stringify(parsed);
          setPayload(parsed);
          if (currentJson.current !== saved.current) {
            baseRevision.current = stored.revision;
            if (stored.revision !== initial.revision) {
              setError(
                "This browser has edits based on an older revision. Review them, then reload the saved draft or save a separate copy.",
              );
              setStatus("conflict");
              return;
            }
            setStatus("unsaved");
            return;
          }
        }
      }
      setStatus("saved");
    } catch {
      setStorageError(
        "Browser recovery data is unavailable or unreadable. Server saving still works; keep this tab open until changes are saved.",
      );
      setStatus("saved");
    }
  }, [initial.kind, initial.revision, storageKey]);
  const remember = useCallback((next: EditorPayload, serialized = JSON.stringify(next)) => {
    current.current = next;
    currentJson.current = serialized;
    setPayload(next);
    setStatus((previous) => (previous === "conflict" ? previous : "unsaved"));
  }, []);
  const change = useCallback(
    (update: (payload: EditorPayload) => EditorPayload, group: HistoryGroup = "") => {
      const before = current.current,
        next = update(before);
      if (before === next) return;
      const serialized = JSON.stringify(next);
      if (currentJson.current === serialized) return;
      const now = Date.now();
      if (!group || lastGroup.current.key !== group || now - lastGroup.current.at > 900) {
        past.current.push(before);
        if (past.current.length > 100) past.current.shift();
      }
      lastGroup.current = { key: group, at: now };
      future.current = [];
      remember(next, serialized);
      return next;
    },
    [remember],
  );
  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (previous) {
      future.current.push(current.current);
      lastGroup.current = { key: "", at: 0 };
      remember(previous);
    }
  }, [remember]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next) {
      past.current.push(current.current);
      lastGroup.current = { key: "", at: 0 };
      remember(next);
    }
  }, [remember]);
  const flush = useCallback(async (): Promise<boolean> => {
    while (inflight.current) {
      if (!(await inflight.current)) return false;
    }
    if (status === "loading" || status === "conflict") return false;
    const serialized = currentJson.current;
    if (serialized === saved.current) {
      setError(null);
      setStatus("saved");
      return true;
    }
    const sending = current.current,
      observed = baseRevision.current;
    const identity =
      retry.current?.serialized === serialized && retry.current.revision === observed
        ? retry.current.key
        : newIdentity();
    retry.current = { serialized, revision: observed, key: identity };
    setStatus("saving");
    const operation = (async () => {
      try {
        const result = await saveWorkspaceRecord({
          data: { id: initial.id, revision: observed, idempotencyKey: identity, payload: sending },
        });
        if (!result.ok) {
          setError(result.error.title);
          setStatus(result.error.status === 409 ? "conflict" : "unsaved");
          return false;
        }
        baseRevision.current = result.value.revision;
        setRevision(result.value.revision);
        saved.current = serialized;
        retry.current = null;
        setError(null);
        setStatus(currentJson.current === serialized ? "saved" : "unsaved");
        return true;
      } catch {
        setError(
          "Couldn’t save to River. Your edits are still in this tab. Check your connection and try again.",
        );
        setStatus("unsaved");
        return false;
      } finally {
        inflight.current = null;
      }
    })();
    inflight.current = operation;
    return operation;
  }, [initial.id, status]);
  const clearRecovery = useCallback(() => {
    // A second tab may have written a more recent draft to this same key.
    if (recovery.current && localStorage.getItem(storageKey) === recovery.current)
      localStorage.removeItem(storageKey);
    recovery.current = null;
  }, [storageKey]);
  useEffect(() => {
    if (status === "loading") return;
    try {
      if (status === "saved") {
        clearRecovery();
      } else if (status !== "saving") {
        const raw = JSON.stringify({
          version: 1,
          revision: status === "conflict" ? baseRevision.current : revision,
          payload,
        });
        if (raw !== recovery.current) localStorage.setItem(storageKey, raw);
        recovery.current = raw;
      }
    } catch {
      setStorageError(
        "Browser recovery storage is unavailable. Keep this tab open until the server confirms saving.",
      );
    }
    if (status !== "unsaved" || error) return;
    const timer = setTimeout(() => void flush(), 650);
    return () => clearTimeout(timer);
  }, [payload, status, revision, error, storageKey, flush, clearRecovery]);
  // Client-side links bypass beforeunload. Persist first, and stay if saving failed or more edits arrived.
  useBlocker({
    disabled: status === "saved" || status === "loading",
    enableBeforeUnload: false,
    shouldBlockFn: async () => !(await flush()) || currentJson.current !== saved.current,
  });
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (inflight.current || currentJson.current !== saved.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  return {
    payload,
    revision,
    status,
    error,
    storageError,
    change,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    flush,
    retry: () => {
      if (status !== "conflict") setError(null);
      return flush();
    },
    finishCopy: (snapshot: EditorPayload) => {
      if (current.current !== snapshot || inflight.current) return false;
      try {
        clearRecovery();
      } catch {
        // The copy is safe on the server even if the browser cannot clear local storage.
      }
      saved.current = currentJson.current;
      return true;
    },
    acceptRevision: (record: EditorRecord) => {
      if (record.id !== initial.id || record.kind !== initial.kind || inflight.current) return;
      const next = recordPayload(record);
      const serialized = JSON.stringify(next);
      if (serialized !== currentJson.current) past.current.push(current.current);
      lastGroup.current = { key: "", at: 0 };
      future.current = [];
      retry.current = null;
      saved.current = serialized;
      baseRevision.current = record.revision;
      setRevision(record.revision);
      remember(next, serialized);
      setStatus("saved");
      setError(null);
      return next;
    },
  };
}
