import type { AuditEntry } from "@lazyfga/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest, errorMessage } from "../../lib/api";
import { useSessionStore } from "../../store/sessionStore";

type AuditResponse = { entries?: AuditEntry[]; nextCursor?: string };

export function useAudit(): {
  action: string;
  setAction(action: string): void;
  actor: string;
  setActor(actor: string): void;
  entries: AuditEntry[];
  hasMore: boolean;
  hasToken: boolean;
  hasLoaded: boolean;
  loading: boolean;
  error?: string;
  load(more?: boolean): Promise<void>;
} {
  const token = useSessionStore((state) => state.token);
  const dataRevision = useSessionStore((state) => state.dataRevision);
  const [action, setActionState] = useState("");
  const [actor, setActorState] = useState("");
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const controller = useRef<AbortController | undefined>(undefined);
  const requestVersion = useRef(0);
  const loadingRef = useRef(false);

  const clearResults = useCallback((): void => {
    requestVersion.current += 1;
    controller.current?.abort();
    controller.current = undefined;
    loadingRef.current = false;
    setLoading(false);
    setEntries([]);
    setCursor(undefined);
    setHasLoaded(false);
    setError(undefined);
  }, []);

  useEffect(() => {
    clearResults();
  }, [clearResults, token, dataRevision]);

  const setAction = useCallback(
    (nextAction: string): void => {
      setActionState(nextAction);
      clearResults();
    },
    [clearResults],
  );

  const setActor = useCallback(
    (nextActor: string): void => {
      setActorState(nextActor);
      clearResults();
    },
    [clearResults],
  );

  const load = useCallback(
    async (more = false): Promise<void> => {
      if (!token) {
        clearResults();
        setError("Add an admin token in Connection settings.");
        return;
      }
      if (loadingRef.current || (more && !cursor)) return;
      loadingRef.current = true;
      const version = ++requestVersion.current;
      controller.current?.abort();
      const signalController = new AbortController();
      controller.current = signalController;
      const currentCursor = more ? cursor : undefined;
      const currentAction = action.trim();
      const currentActor = actor.trim();
      const params = new URLSearchParams({ limit: "50" });
      if (currentAction) params.set("action", currentAction);
      if (currentActor) params.set("actor", currentActor);
      if (currentCursor) params.set("cursor", currentCursor);
      setLoading(true);
      setError(undefined);
      if (!more) {
        setEntries([]);
        setCursor(undefined);
        setHasLoaded(true);
      }
      try {
        const data = await apiRequest<AuditResponse>(`/audit?${params.toString()}`, {
          signal: signalController.signal,
        });
        if (version !== requestVersion.current) return;
        const nextEntries = data.entries ?? [];
        setEntries((previous) => (more ? [...previous, ...nextEntries] : nextEntries));
        setCursor(data.nextCursor || undefined);
      } catch (caught) {
        if (version !== requestVersion.current || signalController.signal.aborted) return;
        if (
          !more ||
          (caught instanceof ApiError && (caught.status === 401 || caught.status === 403))
        ) {
          setEntries([]);
          setCursor(undefined);
          setHasLoaded(false);
        }
        setError(errorMessage(caught));
      } finally {
        if (version === requestVersion.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [action, actor, clearResults, cursor, token],
  );

  return {
    action,
    setAction,
    actor,
    setActor,
    entries,
    hasMore: cursor !== undefined,
    hasToken: token.length > 0,
    hasLoaded,
    loading,
    error,
    load,
  };
}
