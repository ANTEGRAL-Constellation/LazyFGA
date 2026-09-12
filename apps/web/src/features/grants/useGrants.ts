import type { GrantEntry, GrantRequest, GrantSubject } from "@lazyfga/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest, errorMessage } from "../../lib/api";
import { useSessionStore } from "../../store/sessionStore";

export interface GrantForm {
  subjectType: string;
  subjectId: string;
  subjectRelation: string;
  relation: string;
  resourceType: string;
  resourceId: string;
  conditionName: string;
}

const EMPTY: GrantForm = {
  subjectType: "user",
  subjectId: "",
  subjectRelation: "",
  relation: "",
  resourceType: "",
  resourceId: "",
  conditionName: "",
};

const IDENT = /^[a-zA-Z0-9_]+$/;
const FORBIDDEN_IN_ID = /[:#*\s]/;

type RevokeBody = {
  subject: GrantSubject;
  relation: string;
  resource: { type: string; id: string };
};

type ListQuery = { query: string; token: string };

function toSubject(form: GrantForm): GrantSubject {
  const subject = { type: form.subjectType.trim(), id: form.subjectId.trim() };
  return form.subjectRelation.trim()
    ? { ...subject, relation: form.subjectRelation.trim() }
    : subject;
}

function toRequest(form: GrantForm): GrantRequest {
  const request: GrantRequest = {
    subject: toSubject(form),
    relation: form.relation.trim(),
    resource: { type: form.resourceType.trim(), id: form.resourceId.trim() },
  };
  if (form.conditionName.trim()) request.condition = { name: form.conditionName.trim() };
  return request;
}

function subjectString(subject: GrantSubject): string {
  return subject.relation
    ? `${subject.type}:${subject.id}#${subject.relation}`
    : `${subject.type}:${subject.id}`;
}

function requestError(form: GrantForm): string | undefined {
  const request = toRequest(form);
  if (!IDENT.test(request.subject.type)) return "Subject type must be a valid identifier.";
  if (!request.subject.id || FORBIDDEN_IN_ID.test(request.subject.id))
    return "Subject ID cannot be empty or contain spaces, :, #, or *.";
  if (request.subject.relation && !IDENT.test(request.subject.relation))
    return "Userset relation must be a valid identifier.";
  if (!IDENT.test(request.relation)) return "Relation must be a valid identifier.";
  if (!IDENT.test(request.resource.type)) return "Resource type must be a valid identifier.";
  if (!request.resource.id || FORBIDDEN_IN_ID.test(request.resource.id))
    return "Resource ID cannot be empty or contain spaces, :, #, or *.";
  if (request.condition && !IDENT.test(request.condition.name))
    return "Condition name must be a valid identifier.";
  return undefined;
}

export function useGrants(): {
  form: GrantForm;
  setForm(form: GrantForm): void;
  busy: boolean;
  mutating: boolean;
  status?: string;
  error?: string;
  entries: GrantEntry[];
  hasToken: boolean;
  hasSearched: boolean;
  grant(): Promise<void>;
  revokeForm(): Promise<void>;
  revokeEntry(entry: GrantEntry): Promise<void>;
  listByResource(): Promise<void>;
  listBySubject(): Promise<void>;
} {
  const token = useSessionStore((state) => state.token);
  const modelRevision = useSessionStore((state) => state.modelRevision);
  const [form, setFormState] = useState<GrantForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [entries, setEntries] = useState<GrantEntry[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const lastQuery = useRef<ListQuery | undefined>(undefined);
  const controller = useRef<AbortController | undefined>(undefined);
  const requestVersion = useRef(0);
  const mutationRef = useRef(false);
  const busyRef = useRef(false);

  const invalidate = useCallback((): void => {
    requestVersion.current += 1;
    controller.current?.abort();
    controller.current = undefined;
    mutationRef.current = false;
    busyRef.current = false;
    setBusy(false);
  }, []);

  useEffect(() => {
    invalidate();
    setEntries([]);
    setHasSearched(false);
    setStatus(undefined);
    setError(undefined);
    lastQuery.current = undefined;
  }, [invalidate, token, modelRevision]);

  const setForm = useCallback(
    (nextForm: GrantForm): void => {
      if (mutationRef.current) return;
      invalidate();
      setFormState(nextForm);
      setEntries([]);
      setHasSearched(false);
      setStatus(undefined);
      setError(undefined);
      lastQuery.current = undefined;
    },
    [invalidate],
  );

  const runList = useCallback(
    async (query: string): Promise<void> => {
      if (!token) {
        invalidate();
        setEntries([]);
        setHasSearched(false);
        setError("Add an admin token in Connection settings.");
        return;
      }
      if (busyRef.current) return;
      busyRef.current = true;
      const version = ++requestVersion.current;
      controller.current?.abort();
      const signalController = new AbortController();
      controller.current = signalController;
      setBusy(true);
      setError(undefined);
      setStatus(undefined);
      setEntries([]);
      setHasSearched(true);
      try {
        const data = await apiRequest<{ grants?: GrantEntry[] }>(`/grants?${query}`, {
          signal: signalController.signal,
        });
        if (version !== requestVersion.current) return;
        setEntries(data.grants ?? []);
        lastQuery.current = { query, token };
      } catch (caught) {
        if (version !== requestVersion.current || signalController.signal.aborted) return;
        setEntries([]);
        setHasSearched(false);
        lastQuery.current = undefined;
        setError(errorMessage(caught));
      } finally {
        if (version === requestVersion.current) {
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [invalidate, token],
  );

  const mutate = useCallback(
    async (method: "POST" | "DELETE", body: GrantRequest | RevokeBody): Promise<void> => {
      if (!token) {
        setError("Add an admin token in Connection settings.");
        return;
      }
      if (busyRef.current) return;
      mutationRef.current = true;
      busyRef.current = true;
      const version = ++requestVersion.current;
      controller.current?.abort();
      const signalController = new AbortController();
      controller.current = signalController;
      setBusy(true);
      setStatus(undefined);
      setError(undefined);
      try {
        const data = await apiRequest<{ created?: boolean; deleted?: boolean }>("/grants", {
          method,
          body: JSON.stringify(body),
          signal: signalController.signal,
        });
        if (version !== requestVersion.current) return;
        setStatus(
          method === "POST"
            ? data.created
              ? "Relationship granted."
              : "Relationship already exists; nothing changed."
            : data.deleted
              ? "Relationship revoked."
              : "Relationship was already absent; nothing changed.",
        );
        const query = lastQuery.current;
        if (query?.token === token) {
          const listData = await apiRequest<{ grants?: GrantEntry[] }>(`/grants?${query.query}`, {
            signal: signalController.signal,
          });
          if (version === requestVersion.current) setEntries(listData.grants ?? []);
        }
      } catch (caught) {
        if (version !== requestVersion.current || signalController.signal.aborted) return;
        setError(errorMessage(caught));
        if (caught instanceof ApiError && (caught.status === 401 || caught.status === 403)) {
          setEntries([]);
          setHasSearched(false);
          lastQuery.current = undefined;
        }
      } finally {
        if (version === requestVersion.current) {
          mutationRef.current = false;
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [token],
  );

  const grant = useCallback(async (): Promise<void> => {
    const invalid = requestError(form);
    if (invalid) {
      setError(invalid);
      return;
    }
    await mutate("POST", toRequest(form));
  }, [form, mutate]);

  const revokeForm = useCallback(async (): Promise<void> => {
    const invalid = requestError(form);
    if (invalid) {
      setError(invalid);
      return;
    }
    const request = toRequest(form);
    await mutate("DELETE", {
      subject: request.subject,
      relation: request.relation,
      resource: request.resource,
    });
  }, [form, mutate]);

  const revokeEntry = useCallback(
    async (entry: GrantEntry): Promise<void> =>
      mutate("DELETE", {
        subject: entry.subject,
        relation: entry.relation,
        resource: entry.resource,
      }),
    [mutate],
  );

  const listByResource = useCallback(async (): Promise<void> => {
    const type = form.resourceType.trim();
    const id = form.resourceId.trim();
    if (!type || !id) {
      setError("Enter both a resource type and resource ID to search by resource.");
      return;
    }
    await runList(`resource=${encodeURIComponent(`${type}:${id}`)}`);
  }, [form.resourceId, form.resourceType, runList]);

  const listBySubject = useCallback(async (): Promise<void> => {
    const subject = toSubject(form);
    if (!subject.type || !subject.id) {
      setError("Enter both a subject type and subject ID to search by subject.");
      return;
    }
    const resourceType = form.resourceType.trim();
    const query = `subject=${encodeURIComponent(subjectString(subject))}${
      resourceType ? `&resourceType=${encodeURIComponent(resourceType)}` : ""
    }`;
    await runList(query);
  }, [form, runList]);

  return {
    form,
    setForm,
    mutating: busy && mutationRef.current,
    busy,
    status,
    error,
    entries,
    hasSearched,
    hasToken: token.length > 0,
    grant,
    revokeForm,
    revokeEntry,
    listByResource,
    listBySubject,
  };
}
