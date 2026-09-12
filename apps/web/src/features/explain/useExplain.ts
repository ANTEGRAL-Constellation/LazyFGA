import type { EvaluationRequest, EvaluationResponse, ReasonResult } from "@lazyfga/shared";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { apiRequest, errorMessage } from "../../lib/api";
import { useExplainStore, type Highlight } from "../../store/explainStore";
import { useModelStore } from "../../store/modelStore";
import { useSessionStore } from "../../store/sessionStore";

function computeHighlight(req: EvaluationRequest, reason: ReasonResult): Highlight {
  if (!reason.path || reason.path.length === 0) return { nodes: [], edges: [] };
  const nodes = new Set<string>([req.resource.type]);
  const edges: string[] = [];
  let previous = req.resource.type;
  for (const step of reason.path) {
    if (step.via === "role") {
      nodes.add(step.on);
      if (step.group) nodes.add(step.group);
    } else {
      nodes.add(step.parent);
      edges.push(`${previous}|${step.relation}|${step.parent}`);
      previous = step.parent;
    }
  }
  return { nodes: [...nodes], edges };
}

function isReasonResult(value: unknown): value is ReasonResult {
  return (
    !!value &&
    typeof value === "object" &&
    "decision" in value &&
    "text" in value &&
    typeof value.decision === "boolean" &&
    typeof value.text === "string"
  );
}

function readReason(response: EvaluationResponse): ReasonResult {
  if (typeof response?.decision !== "boolean") {
    throw new Error("The API returned an invalid evaluation response.");
  }
  const reason = response.context?.reason;
  if (reason === undefined) {
    return {
      decision: response.decision,
      text: response.decision
        ? "The published model allowed this request."
        : "The published model denied this request.",
    };
  }
  if (!isReasonResult(reason) || reason.decision !== response.decision) {
    throw new Error("The API returned an invalid explanation response.");
  }
  return reason;
}

export function useExplain(): {
  token: string;
  run(req: EvaluationRequest): Promise<void>;
  invalidate(): void;
  result?: ReasonResult;
  loading: boolean;
  error?: string;
} {
  const token = useSessionStore((state) => state.token);
  const highlightOwner = useId();
  const dataRevision = useSessionStore((state) => state.dataRevision);
  const modelDsl = useModelStore((state) => state.dsl);
  const setHighlight = useExplainStore((state) => state.setHighlight);
  const clearHighlight = useExplainStore((state) => state.clearHighlight);
  const [result, setResult] = useState<ReasonResult | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const runId = useRef(0);
  const controller = useRef<AbortController | undefined>();

  const invalidate = useCallback((): void => {
    runId.current += 1;
    controller.current?.abort();
    controller.current = undefined;
    setLoading(false);
    setResult(undefined);
    setError(undefined);
    clearHighlight(highlightOwner);
  }, [clearHighlight, highlightOwner]);

  useEffect(() => {
    invalidate();
  }, [token, modelDsl, dataRevision, invalidate]);

  useEffect(
    () => () => {
      controller.current?.abort();
      clearHighlight(highlightOwner);
    },
    [clearHighlight, highlightOwner],
  );

  const run = useCallback(
    async (request: EvaluationRequest): Promise<void> => {
      const requestId = ++runId.current;
      controller.current?.abort();
      const signalController = new AbortController();
      controller.current = signalController;
      setLoading(true);
      setError(undefined);
      setResult(undefined);
      setHighlight(highlightOwner, { nodes: [], edges: [] });

      try {
        const response = await apiRequest<EvaluationResponse>("/access/v1/evaluation", {
          method: "POST",
          body: JSON.stringify({ ...request, options: { reason: true } }),
          signal: signalController.signal,
        });
        if (runId.current !== requestId) return;
        const reason = readReason(response);
        setResult(reason);
        if (useExplainStore.getState().owner === highlightOwner)
          setHighlight(highlightOwner, computeHighlight(request, reason));
      } catch (requestError) {
        if (runId.current !== requestId || signalController.signal.aborted) return;
        setError(errorMessage(requestError));
        clearHighlight(highlightOwner);
      } finally {
        if (runId.current === requestId) {
          setLoading(false);
          controller.current = undefined;
        }
      }
    },
    [clearHighlight, setHighlight, highlightOwner],
  );

  return { token, run, invalidate, result, loading, error };
}
