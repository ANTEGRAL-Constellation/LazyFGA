import {
  describeCondition,
  isValidConditionName,
  validateConditionDef,
  type ConditionDef,
  type ConditionGroup,
  type ConditionLeaf,
  type ConditionNode,
  type ConditionParam,
  type ConditionParamType,
} from "@lazyfga/shared";
import { conditionToCel } from "@lazyfga/compiler";
import { useEffect, useState } from "react";

const PARAM_TYPES: ConditionParamType[] = [
  "timestamp",
  "ipaddress",
  "string",
  "int",
  "double",
  "bool",
];
const TIME_OPS = ["lt", "lte", "gt", "gte"] as const;
const VALUE_OPS = ["eq", "neq", "lt", "lte", "gt", "gte"] as const;
const LEAF_KINDS = ["time", "ip", "value"] as const;

const isGroup = (node: ConditionNode): node is ConditionGroup => "children" in node;

function defaultLeaf(kind: ConditionLeaf["kind"], params: ConditionParam[]): ConditionLeaf {
  const first = (type: ConditionParamType): string =>
    params.find((param) => param.type === type)?.name ?? "";
  if (kind === "time") {
    return {
      kind,
      param: first("timestamp"),
      op: "lt",
      rhs: { kind: "literal", rfc3339: "2026-01-01T09:00:00Z" },
    };
  }
  if (kind === "ip") return { kind, param: first("ipaddress"), op: "in_cidr", cidr: "10.0.0.0/8" };
  const param = params.find((candidate) =>
    ["string", "int", "double", "bool"].includes(candidate.type),
  );
  const value =
    param?.type === "bool" ? false : param?.type === "int" || param?.type === "double" ? 0 : "";
  return { kind, param: param?.name ?? "", op: "eq", value };
}

function replaceParamReference(node: ConditionNode, from: string, to: string): ConditionNode {
  if (isGroup(node))
    return {
      ...node,
      children: node.children.map((child) => replaceParamReference(child, from, to)),
    };
  const leaf = node.param === from ? { ...node, param: to } : node;
  return leaf.kind === "time" && leaf.rhs.kind === "param" && leaf.rhs.param === from
    ? { ...leaf, rhs: { kind: "param", param: to } }
    : leaf;
}

export function ConditionBuilder({
  value,
  onChange,
}: {
  value: ConditionDef;
  onChange(next: ConditionDef): void;
}): JSX.Element {
  const [renamingParam, setRenamingParam] = useState<number | null>(null);
  const [paramNameDraft, setParamNameDraft] = useState("");
  const [paramRenameError, setParamRenameError] = useState("");
  useEffect(() => {
    setRenamingParam(null);
  }, [value.params]);
  const errors = validateConditionDef(value);
  const cel = errors.length === 0 ? conditionToCel(value).cel : null;
  const editableTree: ConditionNode = isGroup(value.tree)
    ? value.tree
    : { op: "and", children: [value.tree] };
  const updateParams = (params: ConditionParam[]): void => onChange({ ...value, params });
  const updateTree = (tree: ConditionNode): void => onChange({ ...value, tree });
  const updateParam = (index: number, patch: Partial<ConditionParam>): void => {
    const previous = value.params[index];
    if (!previous) return;
    const params = value.params.map((param, current) =>
      current === index ? { ...param, ...patch } : param,
    );
    const tree =
      patch.name !== undefined && patch.name !== previous.name
        ? replaceParamReference(value.tree, previous.name, patch.name)
        : value.tree;
    onChange({ ...value, params, tree });
  };
  const removeParam = (index: number): void => {
    const param = value.params[index];
    if (!param) return;
    onChange({
      ...value,
      params: value.params.filter((_, current) => current !== index),
      tree: replaceParamReference(value.tree, param.name, ""),
    });
  };

  return (
    <div className="lf-cond" data-testid="condition-builder">
      <div className="lf-form-grid">
        <label className="lf-field" htmlFor="cond-name">
          Condition name
          <input
            id="cond-name"
            value={value.name}
            onChange={(event) => onChange({ ...value, name: event.target.value })}
            data-testid="cond-name"
          />
        </label>
        <div className="lf-callout">
          <strong>Attribute rule</strong>
          <span className="lf-sub">
            Build time, network, and request-value checks. Save applies this draft to the model.
          </span>
        </div>
      </div>

      <section
        className="lf-cond-params"
        data-testid="cond-params"
        aria-labelledby="condition-parameters-title"
      >
        <div className="lf-panel-head">
          <div>
            <p className="lf-eyebrow">Inputs</p>
            <h3 id="condition-parameters-title">Parameters</h3>
          </div>
          <button
            className="lf-button-ghost"
            type="button"
            onClick={() => updateParams([...value.params, { name: "", type: "string" }])}
            data-testid="cond-param-add"
          >
            Add parameter
          </button>
        </div>
        {value.params.length === 0 ? (
          <p className="lf-empty-state">Add a typed parameter before selecting it in a rule.</p>
        ) : (
          value.params.map((param, index) => (
            <div className="lf-row lf-cond-param" key={index}>
              <label className="lf-field" htmlFor={`cond-param-name-${index}`}>
                Parameter name
                <input
                  id={`cond-param-name-${index}`}
                  value={param.name}
                  readOnly
                  data-testid={`cond-param-name-${index}`}
                />
              </label>
              <label className="lf-field" htmlFor={`cond-param-type-${index}`}>
                Type
                <select
                  id={`cond-param-type-${index}`}
                  value={param.type}
                  onChange={(event) =>
                    updateParam(index, { type: event.target.value as ConditionParamType })
                  }
                  data-testid={`cond-param-type-${index}`}
                >
                  {PARAM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="lf-button-ghost"
                data-testid={`cond-param-rename-${index}`}
                onClick={() => {
                  setRenamingParam(index);
                  setParamNameDraft(param.name);
                  setParamRenameError("");
                }}
              >
                Rename
              </button>
              <button
                className="lf-button-ghost"
                type="button"
                aria-label={`Remove parameter ${param.name || index + 1}`}
                onClick={() => removeParam(index)}
                data-testid={`cond-param-del-${index}`}
              >
                Remove
              </button>
            </div>
          ))
        )}
        {renamingParam !== null && value.params[renamingParam] && (
          <form
            className="lf-rename-form"
            onSubmit={(event) => {
              event.preventDefault();
              const name = paramNameDraft.trim();
              if (
                !isValidConditionName(name) ||
                value.params.some((param, index) => index !== renamingParam && param.name === name)
              ) {
                setParamRenameError(
                  "Use a unique, non-reserved parameter name containing letters, numbers, or underscores.",
                );
                return;
              }
              updateParam(renamingParam, { name });
              setRenamingParam(null);
            }}
          >
            <label className="lf-field">
              New parameter name
              <input
                autoFocus
                value={paramNameDraft}
                onChange={(event) => setParamNameDraft(event.target.value)}
                required
                data-testid="cond-param-rename-input"
              />
            </label>
            <p className="lf-muted">
              Applying a name updates only this parameter's rule references.
            </p>
            {paramRenameError && (
              <p className="lf-errors" role="alert">
                {paramRenameError}
              </p>
            )}
            <div className="lf-actions">
              <button type="submit" className="lf-button-primary">
                Apply parameter name
              </button>
              <button type="button" onClick={() => setRenamingParam(null)}>
                Cancel rename
              </button>
            </div>
          </form>
        )}
      </section>

      <section
        className="lf-cond-rules"
        data-testid="cond-rules"
        aria-labelledby="condition-rules-title"
      >
        <div className="lf-panel-head">
          <div>
            <p className="lf-eyebrow">Logic</p>
            <h3 id="condition-rules-title">Rules</h3>
          </div>
          <span className="lf-sub">
            Groups preserve precedence in the generated CEL expression.
          </span>
        </div>
        <NodeEditor
          node={editableTree}
          params={value.params}
          path=""
          isRoot
          onChange={updateTree}
        />
      </section>

      <section
        className="lf-cond-preview"
        data-testid="cond-preview"
        aria-labelledby="condition-preview-title"
      >
        <p className="lf-eyebrow">Generated expression</p>
        <h3 id="condition-preview-title">CEL preview</h3>
        <code>{cel ?? "Fix the validation issues to generate a valid CEL expression."}</code>
        <p className="lf-muted">{describeCondition(value.tree)}</p>
      </section>

      {errors.length > 0 && (
        <div className="lf-errors" data-testid="cond-errors" role="alert">
          <strong>Fix these issues before saving</strong>
          <ul>
            {errors.map((error, index) => (
              <li key={`${error.path}-${index}`}>
                <strong>{error.code}</strong>: {error.message}{" "}
                <span className="lf-sub">({error.path})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function NodeEditor({
  node,
  params,
  path,
  isRoot = false,
  onChange,
  onRemove,
}: {
  node: ConditionNode;
  params: ConditionParam[];
  path: string;
  isRoot?: boolean;
  onChange(node: ConditionNode): void;
  onRemove?: () => void;
}): JSX.Element {
  if (!isGroup(node))
    return (
      <LeafEditor
        leaf={node}
        params={params}
        path={path}
        onChange={onChange}
        onRemove={onRemove!}
      />
    );
  const changeChild = (index: number, child: ConditionNode): void =>
    onChange({
      ...node,
      children: node.children.map((item, current) => (current === index ? child : item)),
    });
  const removeChild = (index: number): void =>
    onChange({ ...node, children: node.children.filter((_, current) => current !== index) });
  return (
    <fieldset className="lf-cond-group" data-testid={`cond-group-${path || "root"}`}>
      <legend>{isRoot ? "Rule group" : `Nested ${node.op.toUpperCase()} group`}</legend>
      <div className="lf-row">
        <label className="lf-field" htmlFor={`cond-group-op-${path}`}>
          Match
          <select
            id={`cond-group-op-${path}`}
            value={node.op}
            onChange={(event) => onChange({ ...node, op: event.target.value as "and" | "or" })}
            data-testid={isRoot ? "cond-combinator" : `cond-group-op-${path}`}
          >
            <option value="and">all rules (AND)</option>
            <option value="or">any rule (OR)</option>
          </select>
        </label>
        {!isRoot && (
          <button
            className="lf-button-ghost"
            type="button"
            onClick={onRemove}
            aria-label="Remove rule group"
          >
            Remove group
          </button>
        )}
      </div>
      <div className="lf-cond-children">
        {node.children.map((child, index) => (
          <NodeEditor
            key={`${path}-${index}`}
            node={child}
            params={params}
            path={`${path}${path ? "-" : ""}${index}`}
            onChange={(next) => changeChild(index, next)}
            onRemove={() => removeChild(index)}
          />
        ))}
      </div>
      <div className="lf-actions">
        <button
          className="lf-button-ghost"
          type="button"
          onClick={() =>
            onChange({ ...node, children: [...node.children, defaultLeaf("time", params)] })
          }
        >
          Add time rule
        </button>
        <button
          className="lf-button-ghost"
          type="button"
          onClick={() =>
            onChange({ ...node, children: [...node.children, defaultLeaf("ip", params)] })
          }
        >
          Add IP rule
        </button>
        <button
          className="lf-button-ghost"
          type="button"
          onClick={() =>
            onChange({ ...node, children: [...node.children, defaultLeaf("value", params)] })
          }
          data-testid={isRoot ? "cond-rule-add" : undefined}
        >
          Add value rule
        </button>
        <button
          className="lf-button-ghost"
          type="button"
          onClick={() =>
            onChange({
              ...node,
              children: [...node.children, { op: "and", children: [defaultLeaf("value", params)] }],
            })
          }
        >
          Add AND/OR group
        </button>
      </div>
    </fieldset>
  );
}

function LeafEditor({
  leaf,
  params,
  path,
  onChange,
  onRemove,
}: {
  leaf: ConditionLeaf;
  params: ConditionParam[];
  path: string;
  onChange(leaf: ConditionLeaf): void;
  onRemove(): void;
}): JSX.Element {
  const paramType = params.find((param) => param.name === leaf.param)?.type;
  return (
    <div className="lf-row lf-cond-rule" data-testid={`cond-rule-${path}`}>
      <label className="lf-field" htmlFor={`cond-rule-kind-${path}`}>
        Rule type
        <select
          id={`cond-rule-kind-${path}`}
          value={leaf.kind}
          onChange={(event) =>
            onChange(defaultLeaf(event.target.value as ConditionLeaf["kind"], params))
          }
          data-testid={`cond-rule-kind-${path}`}
        >
          {LEAF_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </label>
      <label className="lf-field" htmlFor={`cond-rule-param-${path}`}>
        Parameter
        <select
          id={`cond-rule-param-${path}`}
          value={leaf.param}
          onChange={(event) => onChange({ ...leaf, param: event.target.value })}
          data-testid={`cond-rule-param-${path}`}
        >
          <option value="">Select parameter</option>
          {params.map((param, index) => (
            <option key={`${param.name}-${index}`} value={param.name}>
              {param.name || `Unnamed parameter ${index + 1}`}
            </option>
          ))}
        </select>
      </label>
      {leaf.kind === "time" && (
        <TimeFields leaf={leaf} params={params} path={path} onChange={onChange} />
      )}
      {leaf.kind === "ip" && (
        <label className="lf-field" htmlFor={`cond-rule-cidr-${path}`}>
          CIDR range
          <input
            id={`cond-rule-cidr-${path}`}
            value={leaf.cidr}
            placeholder="10.0.0.0/8"
            onChange={(event) => onChange({ ...leaf, cidr: event.target.value })}
            data-testid={`cond-rule-cidr-${path}`}
          />
        </label>
      )}
      {leaf.kind === "value" && (
        <ValueFields leaf={leaf} paramType={paramType} path={path} onChange={onChange} />
      )}
      <button className="lf-button-ghost" type="button" onClick={onRemove} aria-label="Remove rule">
        Remove rule
      </button>
    </div>
  );
}

function TimeFields({
  leaf,
  params,
  path,
  onChange,
}: {
  leaf: Extract<ConditionLeaf, { kind: "time" }>;
  params: ConditionParam[];
  path: string;
  onChange(leaf: ConditionLeaf): void;
}): JSX.Element {
  return (
    <>
      <label className="lf-field" htmlFor={`cond-rule-op-${path}`}>
        Comparison
        <select
          id={`cond-rule-op-${path}`}
          value={leaf.op}
          onChange={(event) => onChange({ ...leaf, op: event.target.value as typeof leaf.op })}
          data-testid={`cond-rule-op-${path}`}
        >
          {TIME_OPS.map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      </label>
      <label className="lf-field" htmlFor={`cond-rule-rhs-kind-${path}`}>
        Compare with
        <select
          id={`cond-rule-rhs-kind-${path}`}
          value={leaf.rhs.kind}
          onChange={(event) =>
            onChange({
              ...leaf,
              rhs:
                event.target.value === "param"
                  ? { kind: "param", param: "" }
                  : { kind: "literal", rfc3339: "2026-01-01T09:00:00Z" },
            })
          }
        >
          <option value="literal">timestamp</option>
          <option value="param">parameter</option>
        </select>
      </label>
      {leaf.rhs.kind === "literal" ? (
        <label className="lf-field" htmlFor={`cond-rule-rhs-${path}`}>
          Timestamp
          <input
            id={`cond-rule-rhs-${path}`}
            value={leaf.rhs.rfc3339}
            onChange={(event) =>
              onChange({ ...leaf, rhs: { kind: "literal", rfc3339: event.target.value } })
            }
            data-testid={`cond-rule-rhs-${path}`}
          />
        </label>
      ) : (
        <label className="lf-field" htmlFor={`cond-rule-rhs-${path}`}>
          Timestamp parameter
          <select
            id={`cond-rule-rhs-${path}`}
            value={leaf.rhs.param}
            onChange={(event) =>
              onChange({ ...leaf, rhs: { kind: "param", param: event.target.value } })
            }
            data-testid={`cond-rule-rhs-${path}`}
          >
            <option value="">Select parameter</option>
            {params
              .filter((param) => param.type === "timestamp")
              .map((param, index) => (
                <option key={`${param.name}-${index}`} value={param.name}>
                  {param.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </>
  );
}

function ValueFields({
  leaf,
  paramType,
  path,
  onChange,
}: {
  leaf: Extract<ConditionLeaf, { kind: "value" }>;
  paramType: ConditionParamType | undefined;
  path: string;
  onChange(leaf: ConditionLeaf): void;
}): JSX.Element {
  const numeric = paramType === "int" || paramType === "double";
  const boolean = paramType === "bool";
  const allowedOps = boolean ? VALUE_OPS.slice(0, 2) : VALUE_OPS;
  return (
    <>
      <label className="lf-field" htmlFor={`cond-rule-op-${path}`}>
        Comparison
        <select
          id={`cond-rule-op-${path}`}
          value={leaf.op}
          onChange={(event) => onChange({ ...leaf, op: event.target.value as typeof leaf.op })}
          data-testid={`cond-rule-op-${path}`}
        >
          {allowedOps.map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      </label>
      {boolean ? (
        <label className="lf-field" htmlFor={`cond-rule-value-${path}`}>
          Value
          <select
            id={`cond-rule-value-${path}`}
            value={String(leaf.value)}
            onChange={(event) => onChange({ ...leaf, value: event.target.value === "true" })}
            data-testid={`cond-rule-value-${path}`}
          >
            <option value="true">true</option>
            <option value="false">false</option>
          </select>
        </label>
      ) : (
        <label className="lf-field" htmlFor={`cond-rule-value-${path}`}>
          Value
          <input
            id={`cond-rule-value-${path}`}
            type={numeric ? "number" : "text"}
            step={paramType === "int" ? "1" : "any"}
            value={String(leaf.value)}
            onChange={(event) => {
              const raw = event.target.value;
              onChange({
                ...leaf,
                value: numeric && raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : raw,
              });
            }}
            data-testid={`cond-rule-value-${path}`}
          />
        </label>
      )}
    </>
  );
}
