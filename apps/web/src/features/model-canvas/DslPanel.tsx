import { useState } from "react";
import { useModelStore } from "../../store/modelStore";

export function DslPanel() {
  const dsl = useModelStore((state) => state.dsl);
  const errors = useModelStore((state) => state.errors);
  const coverage = useModelStore((state) => state.coverage);
  const compileError = useModelStore((state) => state.compileError);
  const importError = useModelStore((state) => state.importError);
  const readOnly = useModelStore((state) => state.readOnly);
  const loadFromDsl = useModelStore((state) => state.loadFromDsl);
  const [draft, setDraft] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(dsl);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([dsl], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "lazyfga-model.fga";
    link.click();
    URL.revokeObjectURL(url);
  };
  const canExport = dsl.length > 0 && !compileError && (readOnly || errors.length === 0);

  return (
    <aside className="lf-dsl" aria-labelledby="dsl-title">
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Model source</p>
          <h2 id="dsl-title">OpenFGA DSL</h2>
          <p className="lf-sub">
            {readOnly ? "Original advanced DSL source" : "Generated from this local draft"}
          </p>
        </div>
        <div className="lf-actions">
          <button className="lf-button-ghost" type="button" onClick={copy} disabled={!canExport}>
            Copy
          </button>
          <button
            className="lf-button-ghost"
            type="button"
            onClick={download}
            disabled={!canExport}
          >
            Export .fga
          </button>
        </div>
      </div>
      {copyState === "copied" && (
        <p className="lf-status" role="status">
          DSL copied to clipboard.
        </p>
      )}
      {copyState === "error" && (
        <p className="lf-parse-error" role="alert">
          Clipboard access was unavailable. Select the source to copy it.
        </p>
      )}
      {compileError && (
        <div className="lf-errors" data-testid="compile-error">
          <h3>Current draft cannot be compiled</h3>
          <p>{compileError}</p>
          <p>No DSL is exported while the current model is invalid.</p>
        </div>
      )}
      <pre className="lf-dsl-pre" data-testid="dsl-preview" aria-label="OpenFGA DSL preview">
        {dsl || "No exportable DSL for the current invalid draft."}
      </pre>
      {errors.length > 0 && (
        <div className="lf-errors" data-testid="validation-errors">
          <h3>Validation ({errors.length})</h3>
          <ul>
            {errors.map((error, index) => (
              <li key={index}>
                <code>{error.code}</code> <span className="lf-path">{error.path}</span> —{" "}
                {error.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {coverage && !coverage.fullyRepresentable && (
        <div className="lf-callout" data-testid="coverage-advanced">
          <h3>Advanced DSL is read-only</h3>
          {coverage.parseError && <p className="lf-parse-error">{coverage.parseError}</p>}
          {coverage.advanced.length > 0 && (
            <ul>
              {coverage.advanced.map((item, index) => (
                <li key={index}>
                  {item.type}.<strong>{item.relation}</strong>: {item.reason}
                </li>
              ))}
            </ul>
          )}
          {coverage.notes?.map((note, index) => (
            <p key={index}>{note}</p>
          ))}
        </div>
      )}
      <details className="lf-import">
        <summary>Import an OpenFGA model</summary>
        <p className="lf-muted">
          Import replaces the local draft. Export a copy first to keep your current work.
        </p>
        <label className="lf-field">
          OpenFGA model source
          <textarea
            data-testid="dsl-import"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Paste an OpenFGA .fga model"
            rows={8}
          />
        </label>
        <div className="lf-actions">
          <button
            className="lf-button-primary"
            data-testid="load-dsl"
            type="button"
            onClick={() => loadFromDsl(draft)}
            disabled={!draft.trim()}
          >
            Import DSL
          </button>
          <button
            className="lf-button-ghost"
            type="button"
            onClick={() => setDraft("")}
            disabled={!draft}
          >
            Clear
          </button>
        </div>
        {importError && (
          <p className="lf-parse-error" data-testid="import-error" role="alert">
            {importError}
          </p>
        )}
      </details>
    </aside>
  );
}
