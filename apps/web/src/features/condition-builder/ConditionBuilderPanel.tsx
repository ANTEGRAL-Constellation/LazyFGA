import {
  isValidConditionName,
  validateConditionDef,
  type ConditionDef,
  type SubjectRef,
} from "@lazyfga/shared";
import { useEffect, useRef, useState } from "react";
import { useModelStore } from "../../store/modelStore";
import { ConditionBuilder } from "./ConditionBuilder";

const newConditionDef = (name: string): ConditionDef => ({
  name,
  params: [
    { name: "current_time", type: "timestamp" },
    { name: "expiry", type: "timestamp" },
  ],
  tree: { kind: "time", param: "current_time", op: "lt", rhs: { kind: "param", param: "expiry" } },
});

const subjectLabel = (subject: SubjectRef): string => {
  const base = subject.kind === "user" ? "user" : `${subject.group}#member`;
  return subject.condition !== undefined ? `${base} [${subject.condition}]` : base;
};
const NO_CONDITIONS: ConditionDef[] = [];
const copy = (definition: ConditionDef): ConditionDef =>
  JSON.parse(JSON.stringify(definition)) as ConditionDef;

export function ConditionBuilderPanel(): JSX.Element {
  const conditions = useModelStore((state) => state.ir.conditions) ?? NO_CONDITIONS;
  const resources = useModelStore((state) => state.ir.resources);
  const readOnly = useModelStore((state) => state.readOnly);
  const addCondition = useModelStore((state) => state.addCondition);
  const updateCondition = useModelStore((state) => state.updateCondition);
  const removeCondition = useModelStore((state) => state.removeCondition);
  const setAssignmentCondition = useModelStore((state) => state.setAssignmentCondition);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<ConditionDef | null>(null);
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const mutationError = useModelStore((state) => state.mutationError);
  const storageError = useModelStore((state) => state.storageError);
  const sourceDefinition = useRef("");
  const selectedDef = conditions.find((condition) => condition.name === selected) ?? null;
  const selectedDefinitionText = JSON.stringify(selectedDef);
  const dirty =
    draft !== null && selectedDef !== null && JSON.stringify(draft) !== JSON.stringify(selectedDef);

  useEffect(() => {
    if (selected === null && conditions[0]) {
      setSelected(conditions[0].name);
      setDraft(copy(conditions[0]));
    } else if (selected !== null && !selectedDef) {
      setSelected(null);
      setDraft(null);
    } else if (selectedDef && sourceDefinition.current !== selectedDefinitionText) {
      setDraft(copy(selectedDef));
      setPendingSelection(null);
      setSaveError(null);
    }
    sourceDefinition.current = selectedDefinitionText;
  }, [conditions, selected, selectedDef, selectedDefinitionText]);

  const open = (name: string): void => {
    const definition = conditions.find((condition) => condition.name === name);
    if (!definition) return;
    setSelected(name);
    setDraft(copy(definition));
    setSaveError(null);
    setPendingSelection(null);
  };
  const requestSelection = (name: string): void => {
    if (name === selected) return;
    if (dirty) {
      setPendingSelection(name);
      return;
    }
    open(name);
  };
  const add = (): void => {
    if (
      dirty &&
      !window.confirm("Create another condition and discard the unsaved edits to this condition?")
    )
      return;
    const names = new Set(conditions.map((condition) => condition.name));
    let index = conditions.length + 1;
    let name = `condition_${index}`;
    while (names.has(name)) name = `condition_${++index}`;
    const definition = newConditionDef(name);
    addCondition(definition);
    const failure = useModelStore.getState().mutationError;
    if (failure) {
      setSaveError(failure);
      return;
    }
    setSelected(name);
    setDraft(copy(definition));
    setSaveError(null);
  };
  const save = (): void => {
    if (!selectedDef || !draft) return;
    const errors = validateConditionDef(draft);
    if (!isValidConditionName(draft.name))
      errors.unshift({
        code: "BAD_NAME",
        path: "name",
        message:
          "Use a unique identifier: letters, numbers, and underscores; it cannot start with a number or use a reserved word.",
      });
    if (
      draft.name !== selectedDef.name &&
      conditions.some((condition) => condition.name === draft.name)
    ) {
      setSaveError(`A condition named "${draft.name}" already exists. Choose a different name.`);
      return;
    }
    if (errors.length > 0) {
      setSaveError(
        `Fix ${errors.length} validation issue${errors.length === 1 ? "" : "s"} shown below before saving.`,
      );
      return;
    }
    updateCondition(selectedDef.name, draft);
    const failure = useModelStore.getState().mutationError;
    if (failure) {
      setSaveError(failure);
      return;
    }
    if (pendingSelection) {
      open(pendingSelection);
    } else {
      setSelected(draft.name);
      setDraft(copy(draft));
      setSaveError(null);
    }
  };
  const discardAndOpen = (): void => {
    if (pendingSelection) open(pendingSelection);
  };
  const remove = (): void => {
    if (!selectedDef) return;
    const message = dirty
      ? `Delete condition "${selectedDef.name}"? Unsaved edits will be discarded and any role assignments using it will be cleared.`
      : `Delete condition "${selectedDef.name}"? Any role assignments using it will be cleared.`;
    if (!window.confirm(message)) return;
    removeCondition(selectedDef.name);
    const failure = useModelStore.getState().mutationError;
    if (failure) {
      setSaveError(failure);
      return;
    }
    setSelected(null);
    setDraft(null);
    setSaveError(null);
  };

  return (
    <section
      className="lf-cond-panel"
      data-testid="condition-panel"
      aria-labelledby="conditions-title"
    >
      <header className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Attribute-based access control</p>
          <h2 id="conditions-title">Conditions</h2>
          <p className="lf-sub">
            Compose reusable time, IP, and request-value rules as OpenFGA CEL conditions.
          </p>
        </div>
        {!readOnly && (
          <button className="lf-button-primary" type="button" onClick={add} data-testid="cond-add">
            Create condition
          </button>
        )}
      </header>
      {readOnly && (
        <div className="lf-callout" data-testid="cond-readonly">
          <strong>Advanced model mode</strong>
          <span>
            Conditions are read-only because this model contains advanced DSL constructs. Edit the
            DSL to change them.
          </span>
        </div>
      )}
      {mutationError && !saveError && (
        <p className="lf-errors" role="alert">
          {mutationError}
        </p>
      )}
      {storageError && (
        <p className="lf-errors" role="alert">
          {storageError}. Changes remain in this tab only; export the model before reloading.
        </p>
      )}

      <div className="lf-cond-layout">
        <nav className="lf-cond-list" data-testid="cond-list" aria-label="Conditions">
          {conditions.length === 0 ? (
            <div className="lf-empty-state">
              <strong>No conditions yet</strong>
              <span>Create a reusable rule to limit a role assignment by request context.</span>
              {!readOnly && (
                <button className="lf-button-primary" type="button" onClick={add}>
                  Create your first condition
                </button>
              )}
            </div>
          ) : (
            conditions.map((condition) => (
              <button
                key={condition.name}
                type="button"
                className={condition.name === selected ? "lf-cond-chip sel" : "lf-cond-chip"}
                aria-current={condition.name === selected ? "page" : undefined}
                onClick={() => requestSelection(condition.name)}
                data-testid={`cond-chip-${condition.name}`}
              >
                {condition.name}
              </button>
            ))
          )}
        </nav>

        <div className="lf-cond-detail">
          {pendingSelection && (
            <div className="lf-callout" role="alert">
              <strong>Unsaved edits</strong>
              <span>
                Save this condition or discard its draft before opening another condition.
              </span>
              <div className="lf-actions">
                <button className="lf-button-primary" type="button" onClick={save}>
                  Save draft
                </button>
                <button className="lf-button-ghost" type="button" onClick={discardAndOpen}>
                  Discard edits
                </button>
                <button
                  className="lf-button-ghost"
                  type="button"
                  onClick={() => setPendingSelection(null)}
                >
                  Keep editing
                </button>
              </div>
            </div>
          )}
          {!selectedDef ? (
            conditions.length > 0 && (
              <div className="lf-empty-state">
                Select a condition to review its rule and role attachments.
              </div>
            )
          ) : readOnly ? (
            <ReadOnlyCondition definition={selectedDef} />
          ) : (
            draft && (
              <>
                <ConditionBuilder
                  value={draft}
                  onChange={(next) => {
                    setDraft(next);
                    setSaveError(null);
                  }}
                />
                {saveError && (
                  <div className="lf-parse-error" role="alert">
                    {saveError}
                  </div>
                )}
                <div className="lf-actions">
                  <button
                    className="lf-button-primary"
                    type="button"
                    onClick={save}
                    disabled={!dirty}
                  >
                    Save condition
                  </button>
                  <button
                    className="lf-button-ghost"
                    type="button"
                    onClick={() => {
                      setDraft(copy(selectedDef));
                      setSaveError(null);
                    }}
                  >
                    Discard draft
                  </button>
                  <button
                    className="lf-button-danger"
                    type="button"
                    onClick={remove}
                    data-testid="cond-remove"
                  >
                    Delete condition
                  </button>
                </div>
                <AttachForm
                  resources={resources}
                  conditionName={selectedDef.name}
                  onAttach={setAssignmentCondition}
                />
              </>
            )
          )}
        </div>
      </div>
    </section>
  );
}

function ReadOnlyCondition({ definition }: { definition: ConditionDef }): JSX.Element {
  return (
    <div className="lf-card">
      <h3>{definition.name}</h3>
      <p className="lf-sub">
        {definition.params.map((param) => `${param.name}: ${param.type}`).join(", ") ||
          "No parameters"}
      </p>
      <pre>{JSON.stringify(definition.tree, null, 2)}</pre>
    </div>
  );
}

function AttachForm({
  resources,
  conditionName,
  onAttach,
}: {
  resources: { name: string; roles: { name: string; assignableBy: SubjectRef[] }[] }[];
  conditionName: string;
  onAttach(type: string, role: string, subjectIndex: number, condition: string | null): void;
}): JSX.Element {
  const initialType = resources[0]?.name ?? "";
  const [type, setType] = useState(initialType);
  const resource = resources.find((item) => item.name === type) ?? resources[0];
  const [role, setRole] = useState("");
  const roleObject = resource?.roles.find((item) => item.name === role) ?? resource?.roles[0];
  const [subjectIndex, setSubjectIndex] = useState(0);
  const subjects = roleObject?.assignableBy ?? [];
  const safeIndex = subjectIndex < subjects.length ? subjectIndex : 0;
  const canAttach = Boolean(resource && roleObject && subjects.length > 0);
  const attached = subjects[safeIndex]?.condition === conditionName;

  return (
    <section
      className="lf-cond-attach lf-card"
      data-testid="cond-attach"
      aria-labelledby="condition-attach-title"
    >
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Role assignment</p>
          <h3 id="condition-attach-title">Attach “{conditionName}”</h3>
          <p className="lf-sub">
            Apply this condition to one existing subject assignment for a role.
          </p>
        </div>
      </div>
      {resources.length === 0 ? (
        <p className="lf-empty-state">
          Create a resource and role assignment in Model Studio before attaching this condition.
        </p>
      ) : (
        <>
          <div className="lf-form-grid">
            <label className="lf-field" htmlFor="cond-attach-type">
              Resource
              <select
                id="cond-attach-type"
                value={resource?.name ?? ""}
                onChange={(event) => {
                  setType(event.target.value);
                  setRole("");
                  setSubjectIndex(0);
                }}
                data-testid="cond-attach-type"
              >
                {resources.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lf-field" htmlFor="cond-attach-role">
              Role
              <select
                id="cond-attach-role"
                value={roleObject?.name ?? ""}
                onChange={(event) => {
                  setRole(event.target.value);
                  setSubjectIndex(0);
                }}
                data-testid="cond-attach-role"
              >
                {resource?.roles.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lf-field" htmlFor="cond-attach-subject">
              Subject assignment
              <select
                id="cond-attach-subject"
                value={String(safeIndex)}
                onChange={(event) => setSubjectIndex(Number(event.target.value))}
                disabled={!canAttach}
                data-testid="cond-attach-subject"
              >
                {subjects.map((subject, index) => (
                  <option key={index} value={index}>
                    {subjectLabel(subject)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!canAttach && (
            <p className="lf-sub">
              This role has no assignable subjects yet. Add one in Model Studio, then return here.
            </p>
          )}
          <div className="lf-actions">
            <button
              className="lf-button-primary"
              type="button"
              disabled={!canAttach || attached}
              onClick={() =>
                resource &&
                roleObject &&
                onAttach(resource.name, roleObject.name, safeIndex, conditionName)
              }
              data-testid="cond-attach-set"
            >
              {attached ? "Attached" : "Attach condition"}
            </button>
            <button
              className="lf-button-ghost"
              type="button"
              disabled={!canAttach || !subjects[safeIndex]?.condition}
              onClick={() =>
                resource && roleObject && onAttach(resource.name, roleObject.name, safeIndex, null)
              }
              data-testid="cond-attach-clear"
            >
              Clear condition
            </button>
          </div>
        </>
      )}
    </section>
  );
}
