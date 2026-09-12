import type { GrantEntry } from "@lazyfga/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useGrants, type GrantForm } from "./useGrants";
import { useSessionStore } from "../../store/sessionStore";

const FORBIDDEN_IN_ID = /[:#*\s]/;

function isRevocable(entry: GrantEntry): boolean {
  return !FORBIDDEN_IN_ID.test(entry.subject.id) && !FORBIDDEN_IN_ID.test(entry.resource.id);
}

function subjectLabel(entry: GrantEntry): string {
  return `${entry.subject.type}:${entry.subject.id}${entry.subject.relation ? `#${entry.subject.relation}` : ""}`;
}

export function GrantsPanel(): JSX.Element {
  const grants = useGrants();
  const [revokeTarget, setRevokeTarget] = useState<GrantEntry | "form">();
  const dialog = useRef<HTMLDialogElement>(null);
  const token = useSessionStore((state) => state.token);
  useEffect(() => {
    if (revokeTarget) dialog.current?.showModal();
  }, [revokeTarget]);
  useEffect(() => {
    const close = () => setRevokeTarget(undefined);
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, []);
  useEffect(() => {
    setRevokeTarget(undefined);
  }, [token]);
  const form = grants.form;
  const set = (patch: Partial<GrantForm>): void => grants.setForm({ ...form, ...patch });
  const subjectPreview = form.subjectRelation.trim()
    ? `${form.subjectType.trim() || "subject"}:${form.subjectId.trim() || "id"}#${form.subjectRelation.trim()}`
    : `${form.subjectType.trim() || "subject"}:${form.subjectId.trim() || "id"}`;
  const tuplePreview = `${form.resourceType.trim() || "resource"}:${form.resourceId.trim() || "id"}#${
    form.relation.trim() || "relation"
  }@${subjectPreview}${form.conditionName.trim() ? ` (with ${form.conditionName.trim()})` : ""}`;

  const confirmRevoke = (): void => {
    const target = revokeTarget;
    setRevokeTarget(undefined);
    if (target === "form") void grants.revokeForm();
    else if (target) void grants.revokeEntry(target);
  };

  const onGrant = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void grants.grant();
  };

  return (
    <section className="lf-grants" data-testid="grants-panel" aria-labelledby="relationships-title">
      <header className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Tuple management</p>
          <h2 id="relationships-title">Relationships</h2>
          <p className="lf-sub">Grant, find, and revoke direct OpenFGA relationships.</p>
        </div>
      </header>
      {!grants.hasToken && (
        <p className="lf-callout">
          Add an admin token in Connection settings to manage relationships.
        </p>
      )}

      <form className="lf-grants-form lf-card" onSubmit={onGrant}>
        <fieldset disabled={grants.mutating}>
          <div className="lf-panel-head">
            <div>
              <h3>Relationship</h3>
              <p className="lf-muted">
                Define one direct tuple. The published model remains the authority.
              </p>
            </div>
          </div>
          <div className="lf-form-grid">
            <label className="lf-field">
              Subject type
              <input
                value={form.subjectType}
                onChange={(event) => set({ subjectType: event.target.value })}
                placeholder="user"
                data-testid="grants-subject-type"
                autoComplete="off"
              />
            </label>
            <label className="lf-field">
              Subject ID
              <input
                value={form.subjectId}
                onChange={(event) => set({ subjectId: event.target.value })}
                placeholder="alice"
                data-testid="grants-subject-id"
                autoComplete="off"
              />
            </label>
            <label className="lf-field">
              Userset relation <span className="lf-muted">(optional)</span>
              <input
                value={form.subjectRelation}
                onChange={(event) => set({ subjectRelation: event.target.value })}
                placeholder="member"
                data-testid="grants-subject-relation"
                autoComplete="off"
              />
            </label>
            <label className="lf-field">
              Relation
              <input
                value={form.relation}
                onChange={(event) => set({ relation: event.target.value })}
                placeholder="editor"
                data-testid="grants-relation"
                autoComplete="off"
              />
            </label>
            <label className="lf-field">
              Resource type
              <input
                value={form.resourceType}
                onChange={(event) => set({ resourceType: event.target.value })}
                placeholder="document"
                data-testid="grants-resource-type"
                autoComplete="off"
              />
            </label>
            <label className="lf-field">
              Resource ID
              <input
                value={form.resourceId}
                onChange={(event) => set({ resourceId: event.target.value })}
                placeholder="brief-123"
                data-testid="grants-resource-id"
                autoComplete="off"
              />
            </label>
            <label className="lf-field">
              Condition <span className="lf-muted">(optional)</span>
              <input
                value={form.conditionName}
                onChange={(event) => set({ conditionName: event.target.value })}
                placeholder="business_hours"
                data-testid="grants-condition"
                autoComplete="off"
              />
            </label>
          </div>
          <div className="lf-callout">
            <strong>Tuple preview</strong>
            <code data-testid="grants-preview">{tuplePreview}</code>
          </div>
          <div className="lf-actions">
            <button
              className="lf-button-primary"
              type="submit"
              disabled={grants.busy}
              data-testid="grants-grant"
            >
              {grants.busy ? "Working…" : "Grant relationship"}
            </button>
            <button
              className="lf-button-danger"
              type="button"
              onClick={() => setRevokeTarget("form")}
              disabled={grants.busy}
              data-testid="grants-revoke"
            >
              Revoke this tuple
            </button>
          </div>
        </fieldset>
      </form>

      <section className="lf-grants-search lf-card" aria-labelledby="relationship-search-title">
        <div className="lf-panel-head">
          <div>
            <h3 id="relationship-search-title">Find relationships</h3>
            <p className="lf-muted">Search is read-only and does not change the tuple above.</p>
          </div>
        </div>
        <div className="lf-actions">
          <button
            className="lf-button-ghost"
            type="button"
            onClick={() => void grants.listByResource()}
            disabled={grants.busy}
            data-testid="grants-list-resource"
          >
            List for this resource
          </button>
          <button
            className="lf-button-ghost"
            type="button"
            onClick={() => void grants.listBySubject()}
            disabled={grants.busy}
            data-testid="grants-list-subject"
          >
            List for this subject
          </button>
        </div>
      </section>

      {grants.status && (
        <p className="lf-status" role="status" data-testid="grants-status">
          {grants.status}
        </p>
      )}
      {grants.error && (
        <p className="lf-errors" role="alert" data-testid="grants-error">
          {grants.error}
        </p>
      )}

      <section className="lf-grants-results" aria-labelledby="relationship-results-title">
        <div className="lf-panel-head">
          <div>
            <h3 id="relationship-results-title">Results</h3>
            <p className="lf-muted">Revoke only removes the displayed direct tuple.</p>
          </div>
        </div>
        {!grants.hasSearched && !grants.error && (
          <div className="lf-empty-state">
            Search by resource or subject to inspect direct relationships.
          </div>
        )}
        {grants.busy && grants.hasSearched && (
          <p className="lf-muted" role="status">
            Loading relationships…
          </p>
        )}
        {grants.hasSearched && !grants.busy && !grants.error && grants.entries.length === 0 && (
          <div className="lf-empty-state">No direct relationships match this search.</div>
        )}
        {grants.entries.length > 0 && (
          <div className="lf-table-wrap">
            <table className="lf-grants-table" data-testid="grants-table">
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">Relation</th>
                  <th scope="col">Resource</th>
                  <th scope="col">Condition</th>
                  <th scope="col">
                    <span className="lf-sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {grants.entries.map((entry, index) => (
                  <tr
                    key={`${entry.resource.type}:${entry.resource.id}#${entry.relation}@${subjectLabel(entry)}`}
                  >
                    <td>
                      <code>{subjectLabel(entry)}</code>
                    </td>
                    <td>{entry.relation}</td>
                    <td>
                      <code>
                        {entry.resource.type}:{entry.resource.id}
                      </code>
                    </td>
                    <td>{entry.condition?.name ?? "—"}</td>
                    <td>
                      <button
                        className="lf-button-danger lf-grants-revoke"
                        type="button"
                        onClick={() => setRevokeTarget(entry)}
                        disabled={grants.busy || !isRevocable(entry)}
                        title={
                          isRevocable(entry)
                            ? "Revoke relationship"
                            : "This wildcard or malformed tuple cannot be revoked through this API"
                        }
                        data-testid={`grants-revoke-row-${index}`}
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {revokeTarget && (
        <dialog
          ref={dialog}
          className="lf-dialog"
          onCancel={() => setRevokeTarget(undefined)}
          aria-labelledby="revoke-title"
          aria-describedby="revoke-description"
        >
          <h3 id="revoke-title">Revoke relationship?</h3>
          <p id="revoke-description">
            This removes the direct tuple from the published authorization data. It cannot be undone
            here.
          </p>
          <code>
            {revokeTarget === "form"
              ? tuplePreview
              : `${revokeTarget.resource.type}:${revokeTarget.resource.id}#${revokeTarget.relation}@${subjectLabel(revokeTarget)}`}
          </code>
          <div className="lf-actions">
            <button className="lf-button-danger" type="button" onClick={confirmRevoke}>
              Revoke relationship
            </button>
            <button
              className="lf-button-ghost"
              type="button"
              onClick={() => setRevokeTarget(undefined)}
              autoFocus
            >
              Cancel
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
