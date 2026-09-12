import type { ReasonResult } from "@lazyfga/shared";
import { useMemo, useState } from "react";
import { useExplain } from "./useExplain";

function ResultView({ result }: { result: ReasonResult }) {
  return (
    <section className="lf-explain-result lf-card" data-testid="ex-result" aria-live="polite">
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Published evaluation</p>
          <h3>Decision and reason</h3>
        </div>
        <span
          className={`lf-decision ${result.decision ? "allow" : "deny"}`}
          data-testid="ex-decision"
        >
          {result.decision ? "ALLOW" : "DENY"}
        </span>
      </div>
      {result.truncated && (
        <p className="lf-callout" data-testid="ex-truncated">
          Partial path: the service could not reconstruct the complete decision path.
        </p>
      )}
      <p className="lf-explain-text">{result.text}</p>
      {result.path && result.path.length > 0 && (
        <div>
          <h4>Witnessing path</h4>
          <ol className="lf-path" data-testid="ex-path">
            {result.path.map((step, index) => (
              <li key={`${step.via}-${index}`}>
                {step.via === "role"
                  ? `Role ${step.role} on ${step.on}${step.direct ? " (direct)" : step.group ? ` via ${step.group} group` : ""}`
                  : `Inherited via ${step.relation} from ${step.parent}`}
              </li>
            ))}
          </ol>
        </div>
      )}
      {result.missingLinks && result.missingLinks.length > 0 && (
        <div>
          <h4>Closest missing links</h4>
          <ul className="lf-missing" data-testid="ex-missing">
            {result.missingLinks.map((link, index) => (
              <li key={`${link.kind}-${index}`}>
                {link.kind === "role"
                  ? `Need one of [${link.anyOf.join(", ")}] on ${link.on}`
                  : `Need ${link.needs} via parent relation ${link.relation}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function ExplainPanel(): JSX.Element {
  const explain = useExplain();
  const [subjectType, setSubjectType] = useState("user");
  const [subjectId, setSubjectId] = useState("alice");
  const [action, setAction] = useState("read");
  const [resourceType, setResourceType] = useState("document");
  const [resourceId, setResourceId] = useState("123");
  const [contextText, setContextText] = useState("{}");
  const context = useMemo((): { value?: Record<string, unknown>; error?: string } => {
    try {
      const value: unknown = JSON.parse(contextText);
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return { error: 'Context must be a JSON object, for example {"ip": "10.0.0.4"}.' };
      }
      return { value: value as Record<string, unknown> };
    } catch {
      return { error: "Context must be valid JSON object syntax." };
    }
  }, [contextText]);
  const requestComplete =
    subjectType.trim() &&
    subjectId.trim() &&
    action.trim() &&
    resourceType.trim() &&
    resourceId.trim();

  const submit = (): void => {
    if (!requestComplete || context.error) return;
    void explain.run({
      subject: { type: subjectType.trim(), id: subjectId.trim() },
      action: { name: action.trim() },
      resource: { type: resourceType.trim(), id: resourceId.trim() },
      context: context.value,
    });
  };

  return (
    <section className="lf-explain" data-testid="explain-panel">
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Evaluation inspector</p>
          <h2>Explain a decision</h2>
          <p className="lf-sub">
            Evaluate the published model and inspect its allow or deny reason.
          </p>
        </div>
      </div>
      <form
        className="lf-explain-form lf-card"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="lf-form-grid">
          <label className="lf-field">
            Subject type
            <input
              value={subjectType}
              onChange={(event) => {
                setSubjectType(event.target.value);
                explain.invalidate();
              }}
              data-testid="ex-subject-type"
              required
            />
          </label>
          <label className="lf-field">
            Subject ID
            <input
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
                explain.invalidate();
              }}
              data-testid="ex-subject-id"
              required
            />
          </label>
          <label className="lf-field">
            Action
            <input
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                explain.invalidate();
              }}
              data-testid="ex-action"
              required
            />
          </label>
          <label className="lf-field">
            Resource type
            <input
              value={resourceType}
              onChange={(event) => {
                setResourceType(event.target.value);
                explain.invalidate();
              }}
              data-testid="ex-resource-type"
              required
            />
          </label>
          <label className="lf-field">
            Resource ID
            <input
              value={resourceId}
              onChange={(event) => {
                setResourceId(event.target.value);
                explain.invalidate();
              }}
              data-testid="ex-resource-id"
              required
            />
          </label>
          <label className="lf-field">
            Request context (JSON object)
            <textarea
              value={contextText}
              onChange={(event) => {
                setContextText(event.target.value);
                explain.invalidate();
              }}
              aria-describedby="ex-context-help ex-context-error"
              data-testid="ex-context"
              rows={5}
            />
          </label>
        </div>
        <p id="ex-context-help" className="lf-muted">
          Optional attributes for conditions. Use a JSON object, not an array.
        </p>
        {context.error && (
          <p id="ex-context-error" className="lf-parse-error" role="alert">
            {context.error}
          </p>
        )}
        {!explain.token && (
          <p className="lf-callout" data-testid="ex-token-hint">
            Add an admin/service token in Connection settings before evaluating.
          </p>
        )}
        <div className="lf-actions">
          <button
            className="lf-button-primary"
            data-testid="ex-run"
            type="submit"
            disabled={explain.loading || !explain.token || !!context.error || !requestComplete}
          >
            {explain.loading ? "Evaluating…" : "Evaluate and explain"}
          </button>
        </div>
      </form>
      {explain.error && (
        <p className="lf-errors" role="alert" data-testid="ex-error">
          {explain.error}
        </p>
      )}
      {explain.result ? (
        <ResultView result={explain.result} />
      ) : (
        !explain.loading &&
        !explain.error && (
          <div className="lf-empty-state">
            Enter an assertion to inspect the published model’s decision path.
          </div>
        )
      )}
    </section>
  );
}
