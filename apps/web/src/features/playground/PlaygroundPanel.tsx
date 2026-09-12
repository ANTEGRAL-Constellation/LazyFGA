import { useExplain } from "../explain/useExplain";
import { contextFromCase, usePlayground, type CaseResult, type TestCase } from "./usePlayground";

const expectedToSelect = (expected: boolean | undefined): string =>
  expected === undefined ? "" : expected ? "allow" : "deny";
const selectToExpected = (value: string): boolean | undefined =>
  value === "" ? undefined : value === "allow";

function resultLabel(result: CaseResult | undefined, running: boolean): string {
  if (!result) return running ? "Running" : "Not run";
  if (result.error) return "Error";
  return result.decision ? "ALLOW" : "DENY";
}

export function PlaygroundPanel(): JSX.Element {
  const playground = usePlayground();
  const explain = useExplain();
  const update = (index: number, patch: Partial<TestCase>): void => {
    explain.invalidate();
    playground.setCases(
      playground.cases.map((testCase, current) =>
        current === index ? { ...testCase, ...patch } : testCase,
      ),
    );
  };
  const addCase = (): void => {
    explain.invalidate();
    playground.setCases([
      ...playground.cases,
      {
        subject: { type: "user", id: "" },
        action: { name: "" },
        resource: { type: "", id: "" },
        contextText: "{}",
      },
    ]);
  };
  const removeCase = (index: number): void => {
    explain.invalidate();
    playground.setCases(playground.cases.filter((_, current) => current !== index));
  };

  return (
    <section className="lf-pg" data-testid="playground-panel">
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Assertion runner</p>
          <h2>Playground</h2>
          <p className="lf-sub">Test allow and deny assertions against the published model.</p>
        </div>
        <div className="lf-actions">
          <button className="lf-button-ghost" type="button" onClick={addCase} data-testid="pg-add">
            Add assertion
          </button>
          <button
            className="lf-button-primary"
            type="button"
            onClick={() => void playground.runAll()}
            disabled={playground.running || !playground.token || playground.cases.length === 0}
            data-testid="pg-run"
          >
            {playground.running ? "Running assertions…" : "Run assertions"}
          </button>
        </div>
      </div>
      {!playground.token && (
        <p className="lf-callout" data-testid="pg-token-hint">
          Add an admin/service token in Connection settings before evaluating.
        </p>
      )}
      {playground.policyOptionsError && (
        <p className="lf-callout" role="status">
          {playground.policyOptionsError}
        </p>
      )}
      {playground.storageError && (
        <p className="lf-errors" role="alert">
          {playground.storageError}
        </p>
      )}
      <p className="lf-muted lf-pg-note">
        Results are evaluated against the published model, not the unsaved draft. Policy suggestions
        are optional; type an action and resource type when using a service token.
      </p>
      <datalist id="pg-actions">
        {playground.policyOptions.actions.map((action) => (
          <option key={action} value={action} />
        ))}
      </datalist>
      <datalist id="pg-restypes">
        {playground.policyOptions.resourceTypes.map((resourceType) => (
          <option key={resourceType} value={resourceType} />
        ))}
      </datalist>
      {playground.cases.length === 0 ? (
        <div className="lf-empty-state">
          No assertions yet. Add an assertion to evaluate the published model.
        </div>
      ) : (
        <div className="lf-table-wrap" data-testid="pg-cases">
          <table className="lf-pg-table">
            <thead>
              <tr>
                <th scope="col">Subject</th>
                <th scope="col">Action</th>
                <th scope="col">Resource</th>
                <th scope="col">Context</th>
                <th scope="col">Expected outcome</th>
                <th scope="col">Result</th>
                <th scope="col">
                  <span className="lf-sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {playground.cases.map((testCase, index) => {
                const context = contextFromCase(testCase);
                const result = playground.results[index];
                return (
                  <tr key={index} data-testid={`pg-case-${index}`}>
                    <td>
                      <div className="lf-pg-fields">
                        <label className="lf-sr-only" htmlFor={`pg-subjtype-${index}`}>
                          Subject type
                        </label>
                        <input
                          id={`pg-subjtype-${index}`}
                          value={testCase.subject.type}
                          placeholder="Type"
                          onChange={(event) =>
                            update(index, {
                              subject: { ...testCase.subject, type: event.target.value },
                            })
                          }
                          data-testid={`pg-subjtype-${index}`}
                        />
                        <label className="lf-sr-only" htmlFor={`pg-subject-${index}`}>
                          Subject ID
                        </label>
                        <input
                          id={`pg-subject-${index}`}
                          value={testCase.subject.id}
                          placeholder="ID"
                          onChange={(event) =>
                            update(index, {
                              subject: { ...testCase.subject, id: event.target.value },
                            })
                          }
                          data-testid={`pg-subject-${index}`}
                        />
                      </div>
                    </td>
                    <td>
                      <label className="lf-sr-only" htmlFor={`pg-action-${index}`}>
                        Action
                      </label>
                      <input
                        id={`pg-action-${index}`}
                        value={testCase.action.name}
                        list="pg-actions"
                        placeholder="read"
                        onChange={(event) =>
                          update(index, { action: { name: event.target.value } })
                        }
                        data-testid={`pg-action-${index}`}
                      />
                    </td>
                    <td>
                      <div className="lf-pg-fields">
                        <label className="lf-sr-only" htmlFor={`pg-restype-${index}`}>
                          Resource type
                        </label>
                        <input
                          id={`pg-restype-${index}`}
                          value={testCase.resource.type}
                          list="pg-restypes"
                          placeholder="Type"
                          onChange={(event) =>
                            update(index, {
                              resource: { ...testCase.resource, type: event.target.value },
                            })
                          }
                          data-testid={`pg-restype-${index}`}
                        />
                        <label className="lf-sr-only" htmlFor={`pg-resid-${index}`}>
                          Resource ID
                        </label>
                        <input
                          id={`pg-resid-${index}`}
                          value={testCase.resource.id}
                          placeholder="ID"
                          onChange={(event) =>
                            update(index, {
                              resource: { ...testCase.resource, id: event.target.value },
                            })
                          }
                          data-testid={`pg-resid-${index}`}
                        />
                      </div>
                    </td>
                    <td>
                      <label className="lf-sr-only" htmlFor={`pg-context-${index}`}>
                        Request context JSON object
                      </label>
                      <textarea
                        id={`pg-context-${index}`}
                        className="lf-pg-context"
                        value={testCase.contextText ?? "{}"}
                        onChange={(event) => update(index, { contextText: event.target.value })}
                        aria-invalid={!!context.error}
                        aria-describedby={context.error ? `pg-context-error-${index}` : undefined}
                        data-testid={`pg-context-${index}`}
                        rows={3}
                      />
                      {context.error && (
                        <p id={`pg-context-error-${index}`} className="lf-parse-error" role="alert">
                          {context.error}
                        </p>
                      )}
                    </td>
                    <td>
                      <label className="lf-sr-only" htmlFor={`pg-expected-${index}`}>
                        Expected outcome
                      </label>
                      <select
                        id={`pg-expected-${index}`}
                        value={expectedToSelect(testCase.expected)}
                        onChange={(event) =>
                          update(index, { expected: selectToExpected(event.target.value) })
                        }
                        data-testid={`pg-expected-${index}`}
                      >
                        <option value="">Any outcome</option>
                        <option value="allow">Allow</option>
                        <option value="deny">Deny</option>
                      </select>
                    </td>
                    <td>
                      <output
                        className={`lf-pg-result ${result?.error ? "lf-pg-result-error" : result?.pass === true ? "lf-status" : result?.pass === false ? "lf-errors" : ""}`}
                        data-testid={`pg-result-${index}`}
                        aria-live="polite"
                      >
                        {resultLabel(result, playground.running)}
                        {result?.pass === true && " — matches expected outcome"}
                        {result?.pass === false && " — differs from expected outcome"}
                        {result?.error && ` — ${result.error}`}
                      </output>
                    </td>
                    <td>
                      <div className="lf-pg-case-actions">
                        <button
                          className="lf-button-ghost"
                          type="button"
                          onClick={() => {
                            if (!context.error)
                              void explain.run({
                                subject: testCase.subject,
                                action: testCase.action,
                                resource: testCase.resource,
                                context: context.context,
                              });
                          }}
                          disabled={!playground.token || !!context.error || explain.loading}
                          data-testid={`pg-explain-${index}`}
                        >
                          Explain
                        </button>
                        <button
                          className="lf-button-danger"
                          type="button"
                          onClick={() => removeCase(index)}
                          data-testid={`pg-del-${index}`}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {explain.error && (
        <p className="lf-errors" role="alert">
          {explain.error}
        </p>
      )}
      {explain.result && (
        <section
          className="lf-pg-explain lf-card"
          data-testid="pg-explain-result"
          aria-live="polite"
        >
          <p className="lf-eyebrow">Published evaluation</p>
          <span className={`lf-decision ${explain.result.decision ? "allow" : "deny"}`}>
            {explain.result.decision ? "ALLOW" : "DENY"}
          </span>
          <p className="lf-explain-text">{explain.result.text}</p>
        </section>
      )}
    </section>
  );
}
