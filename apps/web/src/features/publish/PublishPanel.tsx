import { useEffect, useRef, useState } from "react";
import { validateModelIR, type ModelIR, type Policy } from "@lazyfga/shared";
import { apiRequest, ApiError, errorMessage } from "../../lib/api";
import { useModelStore } from "../../store/modelStore";
import { useSessionStore } from "../../store/sessionStore";

interface Version {
  id: string;
  authorizationModelId: string;
  createdAt: string;
  note?: string | null;
}
interface PublishedModel {
  version: Version;
  ir: ModelIR;
  dsl: string;
}
const emptyPolicy: Policy = { id: "", permission: "", resourceType: "", description: "" };

export function PublishPanel({ active }: { active: boolean }) {
  const token = useSessionStore((s) => s.token);
  const ir = useModelStore((s) => s.ir);
  const dsl = useModelStore((s) => s.dsl);
  const errors = useModelStore((s) => s.errors);
  const compileError = useModelStore((s) => s.compileError);
  const readOnly = useModelStore((s) => s.readOnly);
  const [current, setCurrent] = useState<PublishedModel | null>(null);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const [confirmation, setConfirmation] = useState<"publish" | "load" | null>(null);
  const [form, setForm] = useState<Policy>(emptyPolicy);
  const [editing, setEditing] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const mutation = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    generation.current++;
    setCurrent(null);
    setPolicies([]);
    setLoaded(false);
    setError("");
    setStatus("");
    setConfirmation(null);
    setDeleteId(null);
    setForm(emptyPolicy);
    setEditing(false);
  }, [token]);

  useEffect(() => {
    setConfirmation(null);
  }, [ir, dsl, active]);

  useEffect(() => {
    if (!active || !token) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setLoaded(false);
    void Promise.all([
      apiRequest<PublishedModel>("/model/current", { signal: controller.signal }).catch(
        (failure: unknown) => {
          if (failure instanceof ApiError && failure.status === 404) return null;
          throw failure;
        },
      ),
      apiRequest<{ policies: Policy[] }>("/policies", { signal: controller.signal }),
    ])
      .then(([model, policyList]) => {
        if (controller.signal.aborted) return;
        setCurrent(model);
        setPolicies(policyList.policies);
        setLoaded(true);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setCurrent(null);
          setPolicies([]);
          setError(errorMessage(failure));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      setLoading(false);
    };
  }, [active, token, reload]);

  const invalid = readOnly || errors.length > 0 || !!compileError;
  const matchesPublished = !!current && current.dsl === dsl && !invalid;
  const selectedResource = current?.ir.resources.find(
    (resource) => resource.name === form.resourceType,
  );

  async function mutate(operation: () => Promise<void>) {
    if (mutation.current || !token || !loaded) return;
    mutation.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    const requestGeneration = generation.current;
    try {
      await operation();
    } catch (failure) {
      if (requestGeneration === generation.current) setError(errorMessage(failure));
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  async function publish() {
    if (invalid) return;
    const snapshot = { ir, dsl, note: note.trim() };
    const requestToken = token;
    const requestGeneration = generation.current;
    await mutate(async () => {
      const response = await apiRequest<{ version: Version }>("/model", {
        method: "POST",
        body: JSON.stringify({ ir: snapshot.ir, note: snapshot.note || undefined }),
      });
      if (
        useSessionStore.getState().token !== requestToken ||
        generation.current !== requestGeneration
      )
        return;
      setCurrent({
        version: { ...response.version, note: snapshot.note },
        ir: snapshot.ir,
        dsl: snapshot.dsl,
      });
      setConfirmation(null);
      setNote("");
      setStatus(
        "Model published. New access evaluations now use this version. Register a policy below for each action you want to evaluate.",
      );
      setReload((value) => value + 1);
    });
  }

  async function savePolicy() {
    const next = { ...form, id: form.id.trim(), description: form.description?.trim() };
    const requestToken = token;
    const requestGeneration = generation.current;
    await mutate(async () => {
      const response = await apiRequest<{ policy: Policy }>(
        editing ? `/policies/${encodeURIComponent(next.id)}` : "/policies",
        { method: editing ? "PUT" : "POST", body: JSON.stringify(next) },
      );
      if (
        useSessionStore.getState().token !== requestToken ||
        generation.current !== requestGeneration
      )
        return;
      setPolicies((previous) =>
        editing
          ? previous.map((policy) => (policy.id === next.id ? response.policy : policy))
          : [...previous, response.policy],
      );
      setForm(emptyPolicy);
      setEditing(false);
      setStatus(`Policy “${next.id}” ${editing ? "updated" : "created"}.`);
      setReload((value) => value + 1);
    });
  }

  async function deletePolicy(id: string) {
    const requestToken = token;
    const requestGeneration = generation.current;
    await mutate(async () => {
      await apiRequest(`/policies/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (
        useSessionStore.getState().token !== requestToken ||
        generation.current !== requestGeneration
      )
        return;
      setPolicies((previous) => previous.filter((policy) => policy.id !== id));
      if (form.id === id) {
        setForm(emptyPolicy);
        setEditing(false);
      }
      setDeleteId(null);
      setStatus(`Policy “${id}” deleted.`);
      setReload((value) => value + 1);
    });
  }

  return (
    <section className="lf-publish" data-testid="publish-panel">
      <div className="lf-publish-overview">
        <div className="lf-card">
          <p className="lf-eyebrow">01 / DESIGN</p>
          <h3>Local draft</h3>
          <p>Your visual model stays local until you publish it.</p>
          <div className="lf-row">
            <span className="lf-badge">{ir.resources.length} resource types</span>
            <span className={`lf-badge ${invalid ? "lf-badge-warn" : ""}`}>
              {readOnly
                ? "Advanced · read-only"
                : invalid
                  ? "Validation required"
                  : "Ready to publish"}
            </span>
          </div>
        </div>
        <div className="lf-card">
          <p className="lf-eyebrow">02 / PUBLISH</p>
          <h3>Published model</h3>
          <p>
            {current
              ? `Last published ${new Date(current.version.createdAt).toLocaleString()}`
              : loaded
                ? "No model has been published to this API yet."
                : "Connect and load the API to see its current model."}
          </p>
          <span className="lf-badge">
            {matchesPublished
              ? "Draft matches published model"
              : current
                ? "Draft differs from published model"
                : "Awaiting publication"}
          </span>
        </div>
        <div className="lf-card">
          <p className="lf-eyebrow">03 / ENFORCE</p>
          <h3>Named policies</h3>
          <p>Map actions to resource permissions for AuthZEN evaluations.</p>
          <span className="lf-badge">
            {loaded
              ? `${policies.length} registered ${policies.length === 1 ? "policy" : "policies"}`
              : "Not loaded"}
          </span>
        </div>
      </div>
      {!token && (
        <div className="lf-callout">
          Add an admin token in Connection settings to publish a model or manage policies.
        </div>
      )}
      <div className="lf-panel-head">
        <div>
          <h2>Model publication</h2>
          <p className="lf-muted">
            Publishing creates an immutable version and makes it active immediately.
          </p>
        </div>
        <button
          disabled={!token || loading || busy}
          onClick={() => setReload((value) => value + 1)}
        >
          {loading ? "Loading…" : "Refresh published state"}
        </button>
      </div>
      {error && (
        <p className="lf-errors" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="lf-status" role="status">
          {status}
        </p>
      )}
      <div className="lf-card lf-publish-model">
        <div className="lf-form-grid">
          <label className="lf-field">
            Publication note <span className="lf-muted">Optional, recorded with this version</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={busy}
              placeholder="Describe the authorization change"
              maxLength={500}
            />
          </label>
          <div className="lf-publish-version">
            <span className="lf-field">Current version</span>
            <code>{current?.version.id ?? (loaded ? "No published version" : "Not loaded")}</code>
            {current?.version.note && <p className="lf-muted">{current.version.note}</p>}
          </div>
        </div>
        {invalid && (
          <p className="lf-callout">
            {readOnly
              ? "Advanced DSL is preserved for inspection and export. The publishing API accepts visual IR only; publishing this partial model would lose authorization rules and is blocked."
              : "Fix model validation errors in Model studio before publishing. The last valid DSL preview is not a substitute for the current draft."}
          </p>
        )}
        <div className="lf-actions">
          <button
            className="lf-button-primary"
            disabled={!token || !loaded || loading || busy || invalid || matchesPublished}
            onClick={() => setConfirmation("publish")}
          >
            {busy ? "Saving…" : matchesPublished ? "Model is up to date" : "Review & publish"}
          </button>
          <button
            disabled={!current || !loaded || loading || busy}
            onClick={() => setConfirmation("load")}
          >
            Load published model into draft
          </button>
        </div>
        {confirmation && (
          <div className="lf-confirm" role="alert">
            <h3>
              {confirmation === "publish" ? "Activate this model?" : "Replace your local draft?"}
            </h3>
            <p>
              {confirmation === "publish"
                ? "New access evaluations will immediately use this model. Existing relationship data stays in OpenFGA. Review dependent policies and test your access decisions after publishing."
                : "Your current local model will be replaced by the published version. Export the draft from Model studio first if you want to keep a copy."}
            </p>
            <div className="lf-actions">
              <button
                className="lf-button-primary"
                disabled={busy || loading || !loaded || (confirmation === "publish" && invalid)}
                onClick={() => {
                  if (confirmation === "publish") void publish();
                  else if (current) {
                    if (validateModelIR(current.ir).length) {
                      setError(
                        "The published model could not be validated. Your draft was not changed.",
                      );
                      return;
                    }
                    useModelStore.getState().resetTo(current.ir);
                    setConfirmation(null);
                    setStatus("Published model loaded into your local draft.");
                  }
                }}
              >
                {confirmation === "publish" ? "Confirm publication" : "Replace draft"}
              </button>
              <button disabled={busy} onClick={() => setConfirmation(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="lf-panel-head">
        <div>
          <h2>Named policies</h2>
          <p className="lf-muted">
            A policy connects an action to a permission on the published model. Without a matching
            policy, evaluation denies access.
          </p>
        </div>
        <span className="lf-badge">AuthZEN 1.0</span>
      </div>
      <div className="lf-policy-layout">
        <div className="lf-card">
          <h3>{editing ? "Edit policy" : "Create a policy"}</h3>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void savePolicy();
            }}
          >
            <fieldset disabled={!current || !loaded || loading || busy}>
              <label className="lf-field">
                Policy ID
                <input
                  required
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  title="Lowercase letters and digits separated by hyphens"
                  value={form.id}
                  disabled={editing}
                  onChange={(event) => setForm({ ...form, id: event.target.value })}
                  placeholder="can-read-document"
                />
              </label>
              <div className="lf-form-grid">
                <label className="lf-field">
                  Resource type
                  <select
                    required
                    value={form.resourceType}
                    onChange={(event) =>
                      setForm({ ...form, resourceType: event.target.value, permission: "" })
                    }
                  >
                    <option value="">Select a resource</option>
                    {current?.ir.resources.map((resource) => (
                      <option key={resource.name}>{resource.name}</option>
                    ))}
                  </select>
                </label>
                <label className="lf-field">
                  Permission / action
                  <select
                    required
                    value={form.permission}
                    onChange={(event) => setForm({ ...form, permission: event.target.value })}
                  >
                    <option value="">Select a permission</option>
                    {selectedResource?.permissions.map((permission) => (
                      <option key={permission.name}>{permission.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="lf-field">
                Description <span className="lf-muted">Optional</span>
                <textarea
                  rows={3}
                  value={form.description ?? ""}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  placeholder="What access does this policy authorize?"
                />
              </label>
              <div className="lf-actions">
                <button className="lf-button-primary" type="submit">
                  {busy ? "Saving…" : editing ? "Save policy" : "Create policy"}
                </button>
                {editing && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm(emptyPolicy);
                      setEditing(false);
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </div>
            </fieldset>
          </form>
          {!current && (
            <p className="lf-muted">
              Publish a model first to choose its resources and permissions.
            </p>
          )}
        </div>
        <div className="lf-card lf-policy-list">
          <h3>Registered policies</h3>
          {policies.length ? (
            <div className="lf-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Policy</th>
                    <th>Resource / action</th>
                    <th>
                      <span className="lf-sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {policies.map((policy) => (
                    <tr key={policy.id}>
                      <td>
                        <strong>{policy.id}</strong>
                        {policy.description && <p className="lf-muted">{policy.description}</p>}
                      </td>
                      <td>
                        <code>{policy.resourceType}</code>
                        <p>
                          <span className="lf-badge">{policy.permission}</span>
                        </p>
                      </td>
                      <td>
                        <div className="lf-actions">
                          <button
                            disabled={busy || loading || !loaded}
                            onClick={() => {
                              setForm(policy);
                              setEditing(true);
                              setDeleteId(null);
                            }}
                          >
                            Edit<span className="lf-sr-only"> {policy.id}</span>
                          </button>
                          <button
                            className="lf-button-danger"
                            disabled={busy || loading || !loaded}
                            onClick={() => setDeleteId(policy.id)}
                          >
                            Delete<span className="lf-sr-only"> {policy.id}</span>
                          </button>
                        </div>
                        {deleteId === policy.id && (
                          <div className="lf-confirm">
                            <p>
                              Delete “{policy.id}”? Requests relying on this policy will be denied.
                            </p>
                            <div className="lf-actions">
                              <button
                                className="lf-button-danger"
                                disabled={busy || loading || !loaded}
                                onClick={() => void deletePolicy(policy.id)}
                              >
                                Confirm delete
                              </button>
                              <button disabled={busy} onClick={() => setDeleteId(null)}>
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="lf-empty-state">
              <h3>
                {loading ? "Loading policies…" : loaded ? "No policies yet" : "Policies not loaded"}
              </h3>
              <p>
                {loaded
                  ? "Create your first policy to start evaluating access against the published model."
                  : "An admin connection is required to view registered policies."}
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="lf-callout">
        <strong>Next: verify access.</strong> Add a relationship, then run an allow and a deny case
        in <a href="#playground">Playground</a>. Review publication and policy changes in{" "}
        <a href="#activity">Activity</a>.
      </div>
    </section>
  );
}
