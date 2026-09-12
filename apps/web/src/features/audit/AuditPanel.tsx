import { type FormEvent } from "react";
import { useAudit } from "./useAudit";

export function AuditPanel(): JSX.Element {
  const audit = useAudit();

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void audit.load();
  };

  return (
    <section className="lf-audit" data-testid="audit-panel" aria-labelledby="activity-title">
      <header className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Control plane history</p>
          <h2 id="activity-title">Activity</h2>
          <p className="lf-sub">
            Review model, policy, token, and relationship administration events.
          </p>
        </div>
      </header>
      {!audit.hasToken && (
        <p className="lf-callout">Add an admin token in Connection settings to view activity.</p>
      )}

      <form className="lf-audit-form lf-card" onSubmit={onSubmit}>
        <div className="lf-form-grid">
          <label className="lf-field" htmlFor="audit-action">
            Action
            <input
              id="audit-action"
              value={audit.action}
              onChange={(event) => audit.setAction(event.target.value)}
              placeholder="model.publish or token.*"
              data-testid="audit-action"
              autoComplete="off"
            />
            <span className="lf-muted">Use * only as a trailing prefix wildcard.</span>
          </label>
          <label className="lf-field" htmlFor="audit-actor">
            Actor
            <input
              id="audit-actor"
              value={audit.actor}
              onChange={(event) => audit.setActor(event.target.value)}
              placeholder="admin"
              data-testid="audit-actor"
              autoComplete="off"
            />
          </label>
        </div>
        <div className="lf-actions">
          <button
            className="lf-button-primary"
            type="submit"
            disabled={audit.loading}
            data-testid="audit-load"
          >
            {audit.loading ? "Loading…" : "Load activity"}
          </button>
        </div>
      </form>

      {audit.error && (
        <p className="lf-errors" role="alert" data-testid="audit-error">
          {audit.error}
        </p>
      )}

      <section className="lf-audit-results" aria-labelledby="activity-results-title">
        <div className="lf-panel-head">
          <div>
            <h3 id="activity-results-title">Events</h3>
            <p className="lf-muted">Most recent events appear first.</p>
          </div>
        </div>
        {!audit.hasLoaded && !audit.error && (
          <div className="lf-empty-state">Load activity to inspect administrative changes.</div>
        )}
        {audit.loading && audit.hasLoaded && (
          <p className="lf-muted" role="status">
            Loading activity…
          </p>
        )}
        {audit.hasLoaded && !audit.loading && !audit.error && audit.entries.length === 0 && (
          <div className="lf-empty-state">No activity matches these filters.</div>
        )}
        {audit.entries.length > 0 && (
          <div className="lf-table-wrap">
            <table className="lf-audit-table" data-testid="audit-table">
              <thead>
                <tr>
                  <th scope="col">Timestamp</th>
                  <th scope="col">Action</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {audit.entries.map((entry) => {
                  const timestamp = new Date(entry.occurredAt);
                  const displayTimestamp = Number.isNaN(timestamp.valueOf())
                    ? entry.occurredAt
                    : timestamp.toLocaleString();
                  return (
                    <tr key={entry.id}>
                      <td>
                        <time dateTime={entry.occurredAt}>{displayTimestamp}</time>
                      </td>
                      <td>
                        <code>{entry.action}</code>
                      </td>
                      <td>{entry.actor}</td>
                      <td>
                        <code className="lf-audit-details">{JSON.stringify(entry.data)}</code>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {audit.hasMore && (
          <div className="lf-actions">
            <button
              className="lf-button-ghost"
              type="button"
              onClick={() => void audit.load(true)}
              disabled={audit.loading}
              data-testid="audit-more"
            >
              {audit.loading ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </section>
    </section>
  );
}
