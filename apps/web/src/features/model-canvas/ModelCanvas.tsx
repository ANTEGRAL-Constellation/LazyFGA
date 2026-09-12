import { Background, Controls, ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { docFolderTeamIR } from "@lazyfga/shared/fixtures";
import { useExplainStore } from "../../store/explainStore";
import { useModelStore } from "../../store/modelStore";
import type { TypeNodeData } from "./graph";
import { nodeTypes } from "./nodes";
import { useModelGraph } from "./useModelGraph";

export function ModelCanvas({ active }: { active: boolean }) {
  const g = useModelGraph();
  const resetTo = useModelStore((s) => s.resetTo);
  const mutationError = useModelStore((s) => s.mutationError);
  const storageError = useModelStore((s) => s.storageError);
  const highlight = useExplainStore((s) => s.highlight);
  const [resourceName, setResourceName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [relationName, setRelationName] = useState("parent");
  const [renameFrom, setRenameFrom] = useState("");
  const [renameTo, setRenameTo] = useState("");

  const fitGraph = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!active) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => fitGraph.current?.());
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
  const resourceNames = g.ir.resources.map((resource) => resource.name);
  const nodes = g.nodes.map((node) =>
    highlight.nodes.includes(node.id) ? { ...node, className: "lf-hl-node" } : node,
  );
  const edges = g.edges.map((edge) =>
    highlight.edges.includes(edge.id) ? { ...edge, animated: true, className: "lf-hl-edge" } : edge,
  );
  const addResource = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resourceName.trim()) {
      g.addResource(resourceName.trim());
      if (!useModelStore.getState().mutationError) setResourceName("");
    }
  };
  const addGroup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (groupName.trim()) {
      g.addGroup(groupName.trim());
      if (!useModelStore.getState().mutationError) setGroupName("");
    }
  };
  const connect = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (source && target && source !== target && relationName.trim())
      g.connectParent(source, target, relationName.trim());
  };
  const renameResource = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (renameFrom && renameTo.trim()) {
      g.renameResource(renameFrom, renameTo.trim());
      if (!useModelStore.getState().mutationError) {
        setRenameFrom("");
        setRenameTo("");
      }
    }
  };

  return (
    <section
      className="lf-canvas"
      data-testid="model-canvas"
      aria-label="Authorization model canvas"
    >
      <div className="lf-canvas-tools-head">
        <span className="lf-muted">Connect resources. Define access.</span>
        <button
          className="lf-button-ghost"
          data-testid="load-sample"
          type="button"
          onClick={() => {
            if (
              window.confirm(
                "Replace this local draft with the sample model? Your current local draft will be overwritten.",
              )
            ) {
              resetTo(docFolderTeamIR);
            }
          }}
        >
          Reset to sample draft
        </button>
      </div>

      <details className="lf-canvas-tools">
        <summary>
          Edit model <span>Add types, rename, or connect resources</span>
        </summary>
        <div className="lf-toolbar" aria-label="Model editing controls">
          <form className="lf-row" onSubmit={addResource}>
            <label className="lf-field">
              Resource type
              <input
                data-testid="new-resource-name"
                value={resourceName}
                onChange={(event) => setResourceName(event.target.value)}
                disabled={g.readOnly}
                placeholder="document"
                required
              />
            </label>
            <button
              className="lf-button-primary"
              data-testid="add-resource"
              disabled={g.readOnly}
              type="submit"
            >
              Add resource
            </button>
          </form>
          <form className="lf-row" onSubmit={addGroup}>
            <label className="lf-field">
              Group type
              <input
                data-testid="new-group-name"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                disabled={g.readOnly}
                placeholder="team"
                required
              />
            </label>
            <button
              className="lf-button-ghost"
              data-testid="add-group"
              disabled={g.readOnly}
              type="submit"
            >
              Add group
            </button>
          </form>
          <form className="lf-row" onSubmit={renameResource}>
            <label className="lf-field">
              Rename resource
              <select
                value={renameFrom}
                onChange={(event) => setRenameFrom(event.target.value)}
                disabled={g.readOnly}
              >
                <option value="">Choose resource</option>
                {resourceNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lf-field">
              New name
              <input
                value={renameTo}
                onChange={(event) => setRenameTo(event.target.value)}
                disabled={g.readOnly}
                placeholder="file"
                required
              />
            </label>
            <button className="lf-button-ghost" disabled={g.readOnly || !renameFrom} type="submit">
              Rename resource
            </button>
          </form>
          <form className="lf-connect-form" onSubmit={connect}>
            <label className="lf-field">
              Child resource
              <select
                value={source}
                onChange={(event) => setSource(event.target.value)}
                disabled={g.readOnly}
              >
                <option value="">Choose child</option>
                {resourceNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lf-field">
              Parent resource
              <select
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                disabled={g.readOnly}
              >
                <option value="">Choose parent</option>
                {resourceNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lf-field">
              Relation name
              <input
                value={relationName}
                onChange={(event) => setRelationName(event.target.value)}
                disabled={g.readOnly}
                placeholder="parent"
                required
              />
            </label>
            <button
              className="lf-button-primary"
              disabled={g.readOnly || !source || !target || source === target}
              type="submit"
            >
              Connect
            </button>
          </form>
        </div>
      </details>
      <div className="lf-resource-shortcuts" aria-label="Edit resource permissions">
        <span>Permissions</span>
        {resourceNames.map((name) => (
          <button key={name} type="button" onClick={() => g.selectType(name)}>
            {name}
          </button>
        ))}
      </div>

      {g.readOnly && (
        <div className="lf-callout" data-testid="readonly-badge">
          Advanced DSL source is preserved exactly. The graph is read-only and cannot be published
          from visual editing.
        </div>
      )}
      {mutationError && (
        <p className="lf-errors" role="alert">
          {mutationError}
        </p>
      )}
      {storageError && (
        <p className="lf-parse-error" role="alert">
          {storageError}
        </p>
      )}

      <div className="lf-flow-wrap">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={g.onNodesChange}
          onEdgesChange={g.onEdgesChange}
          onEdgesDelete={g.onEdgesDelete}
          onConnect={g.onConnect}
          onInit={(flow) => {
            fitGraph.current = () => {
              void flow.fitView({ padding: 0.2, maxZoom: 1.1 });
            };
            fitGraph.current();
          }}
          nodesConnectable={!g.readOnly}
          nodesDraggable={!g.readOnly}
          deleteKeyCode={g.readOnly ? null : ["Backspace", "Delete"]}
          onNodeDoubleClick={(_, node: Node<TypeNodeData>) => {
            if (node.data.kind === "resource") g.selectType(node.id);
          }}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.25}
          maxZoom={1.5}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </section>
  );
}
