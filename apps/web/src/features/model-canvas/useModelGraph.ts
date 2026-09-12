import type { ModelIR, ValidationError } from "@lazyfga/shared";
import type { Coverage } from "@lazyfga/compiler";
import type { Connection, Edge, EdgeChange, NodeChange } from "@xyflow/react";
import { useMemo, useState } from "react";
import { useModelStore } from "../../store/modelStore";
import {
  advancedByType,
  buildEdges,
  buildNodes,
  type ParentEdgeData,
  type TypeNode,
} from "./graph";

/** ModelIR ⇄ React Flow 노드/엣지 파생 및 변형 액션(lazyfga-5). */
export function useModelGraph() {
  const ir = useModelStore((s) => s.ir);
  const positions = useModelStore((s) => s.positions);
  const coverage = useModelStore((s) => s.coverage);
  const readOnly = useModelStore((s) => s.readOnly);
  const dsl = useModelStore((s) => s.dsl);
  const errors = useModelStore((s) => s.errors);

  const addResource = useModelStore((s) => s.addResource);
  const addGroup = useModelStore((s) => s.addGroup);
  const renameResource = useModelStore((s) => s.renameResource);
  const removeType = useModelStore((s) => s.removeType);
  const connectParent = useModelStore((s) => s.connectParent);
  const disconnectParent = useModelStore((s) => s.disconnectParent);
  const setPosition = useModelStore((s) => s.setPosition);
  const setSelected = useModelStore((s) => s.setSelected);
  const [selectedNodes, setSelectedNodes] = useState<Set<string>>(() => new Set());
  const [selectedEdges, setSelectedEdges] = useState<Set<string>>(() => new Set());

  const advanced = useMemo(() => advancedByType(coverage), [coverage]);
  const nodes = useMemo(
    () =>
      buildNodes(ir, positions, advanced, readOnly).map((node) => ({
        ...node,
        selected: selectedNodes.has(node.id),
      })),
    [ir, positions, advanced, readOnly, selectedNodes],
  );
  const edges = useMemo(
    () => buildEdges(ir).map((edge) => ({ ...edge, selected: selectedEdges.has(edge.id) })),
    [ir, selectedEdges],
  );

  const onNodesChange = (changes: NodeChange<TypeNode>[]): void => {
    const selections = changes.filter((change) => change.type === "select");
    if (selections.length)
      setSelectedNodes((previous) => {
        const next = new Set(previous);
        for (const change of selections) {
          if (change.selected) next.add(change.id);
          else next.delete(change.id);
        }
        return next;
      });
    for (const change of changes) {
      if (change.type === "position" && change.position && !readOnly) {
        setPosition(change.id, change.position);
      } else if (change.type === "remove" && !readOnly) {
        if (
          window.confirm(
            `Remove ${change.id}? Its roles, permissions, and dependent relationships will be deleted.`,
          )
        ) {
          removeType(change.id);
        }
      }
    }
  };

  const onEdgesChange = (changes: EdgeChange[]): void => {
    const selections = changes.filter((change) => change.type === "select");
    if (selections.length)
      setSelectedEdges((previous) => {
        const next = new Set(previous);
        for (const change of selections) {
          if (change.selected) next.add(change.id);
          else next.delete(change.id);
        }
        return next;
      });
  };

  const onEdgesDelete = (deleted: Edge<ParentEdgeData>[]): void => {
    if (readOnly || deleted.length === 0) return;
    if (
      !window.confirm(
        "Remove the selected parent relationship? Permissions that only inherit through it will be updated.",
      )
    )
      return;
    for (const edge of deleted) {
      disconnectParent(edge.source, edge.data?.relationName ?? "parent", edge.target);
    }
  };

  const onConnect = (c: Connection): void => {
    if (c.source && c.target) connectParent(c.source, c.target);
  };

  return {
    ir,
    nodes,
    edges,
    coverage,
    readOnly,
    dsl,
    errors,
    addResource,
    addGroup,
    removeType,
    renameResource,
    connectParent,
    disconnectParent,
    onNodesChange,
    onEdgesChange,
    onEdgesDelete,
    onConnect,
    selectType: setSelected,
  } satisfies {
    ir: ModelIR;
    nodes: TypeNode[];
    edges: Edge<ParentEdgeData>[];
    coverage: Coverage | null;
    readOnly: boolean;
    dsl: string;
    errors: ValidationError[];
    [k: string]: unknown;
  };
}
