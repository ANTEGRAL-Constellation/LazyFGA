import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { TypeNode } from "./graph";

export function TypeNodeView({ data }: NodeProps<TypeNode>) {
  const isGroup = data.kind === "group";
  const advanced = data.advanced.length > 0;
  return (
    <div
      className={`lf-node ${isGroup ? "lf-node-group" : "lf-node-resource"}${advanced ? " lf-node-advanced" : ""}`}
      data-testid={`node-${data.label}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        aria-label={`Connect a child resource to ${data.label}`}
      />
      <div className="lf-node-title">
        <span className="lf-badge">{isGroup ? "Group" : "Resource"}</span>
        <strong>{data.label}</strong>
      </div>
      {isGroup ? (
        <p className="lf-node-meta">
          Members: {data.members} assignable type{data.members === 1 ? "" : "s"}
        </p>
      ) : (
        <dl className="lf-node-counts">
          <div>
            <dt>Roles</dt>
            <dd>{data.roles}</dd>
          </div>
          <div>
            <dt>Permissions</dt>
            <dd>{data.permissions}</dd>
          </div>
        </dl>
      )}
      {advanced && (
        <p
          className="lf-node-badge"
          title={data.advanced.map((item) => `${item.relation}: ${item.reason}`).join("\n")}
        >
          Advanced DSL · read-only
        </p>
      )}
      {!isGroup && <p className="lf-node-hint">Double-click to edit roles and permissions</p>}
      <Handle
        type="source"
        position={Position.Bottom}
        aria-label={`Connect ${data.label} to a parent resource`}
      />
    </div>
  );
}

export const nodeTypes = { lazyfgaType: TypeNodeView };
