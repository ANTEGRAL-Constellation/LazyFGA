import type { EvaluationResponse } from "@lazyfga/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiRequest, errorMessage } from "../../lib/api";
import { useModelStore } from "../../store/modelStore";
import { useSessionStore } from "../../store/sessionStore";

const STORAGE_KEY = "lazyfga.playground.cases";

export interface TestCase {
  subject: { type: string; id: string };
  action: { name: string };
  resource: { type: string; id: string };
  context?: Record<string, unknown>;
  /** Preserves in-progress JSON edits; only a valid object is evaluated. */
  contextText?: string;
  expected?: boolean;
}

export interface CaseResult {
  decision?: boolean;
  pass?: boolean;
  error?: string;
}

export interface PolicyOptions {
  actions: string[];
  resourceTypes: string[];
}

const DEFAULT_CASES: TestCase[] = [
  {
    subject: { type: "user", id: "alice" },
    action: { name: "read" },
    resource: { type: "document", id: "123" },
    contextText: "{}",
  },
];

const emptyPolicyOptions: PolicyOptions = { actions: [], resourceTypes: [] };

function isStringRef(value: unknown, keys: string[]): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return keys.every((key) => typeof record[key] === "string");
}

function isContext(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isTestCase(value: unknown): value is TestCase {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const testCase = value as Record<string, unknown>;
  return (
    isStringRef(testCase.subject, ["type", "id"]) &&
    isStringRef(testCase.action, ["name"]) &&
    isStringRef(testCase.resource, ["type", "id"]) &&
    (testCase.context === undefined || isContext(testCase.context)) &&
    (testCase.contextText === undefined || typeof testCase.contextText === "string") &&
    (testCase.expected === undefined || typeof testCase.expected === "boolean")
  );
}

function normalizeCase(value: TestCase): TestCase {
  const hasContextText = typeof value.contextText === "string";
  const contextText = hasContextText
    ? value.contextText
    : value.context
      ? JSON.stringify(value.context, null, 2)
      : "{}";
  return {
    subject: { type: value.subject.type, id: value.subject.id },
    action: { name: value.action.name },
    resource: { type: value.resource.type, id: value.resource.id },
    ...(!hasContextText && value.context ? { context: value.context } : {}),
    contextText,
    ...(value.expected === undefined ? {} : { expected: value.expected }),
  };
}

function loadCases(): TestCase[] {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return DEFAULT_CASES;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return DEFAULT_CASES;
    const valid = parsed.filter(isTestCase).map(normalizeCase);
    return parsed.length === 0 ? [] : valid.length > 0 ? valid : DEFAULT_CASES;
  } catch {
    return DEFAULT_CASES;
  }
}

export function contextFromCase(testCase: TestCase): {
  context?: Record<string, unknown>;
  error?: string;
} {
  const source =
    testCase.contextText ?? (testCase.context ? JSON.stringify(testCase.context) : "{}");
  try {
    const parsed: unknown = JSON.parse(source);
    if (!isContext(parsed))
      return { error: 'Context must be a JSON object, for example {"ip": "10.0.0.4"}.' };
    return { context: parsed };
  } catch {
    return { error: "Context must be valid JSON object syntax." };
  }
}

function isEvaluationResponse(value: unknown): value is EvaluationResponse {
  return (
    !!value &&
    typeof value === "object" &&
    "decision" in value &&
    typeof value.decision === "boolean"
  );
}

export function usePlayground(): {
  token: string;
  cases: TestCase[];
  setCases(next: TestCase[]): void;
  results: CaseResult[];
  running: boolean;
  runAll(): Promise<void>;
  loadPolicyOptions(): Promise<void>;
  policyOptions: PolicyOptions;
  policyOptionsError?: string;
  storageError?: string;
} {
  const token = useSessionStore((state) => state.token);
  const dataRevision = useSessionStore((state) => state.dataRevision);
  const modelDsl = useModelStore((state) => state.dsl);
  const [cases, setCasesState] = useState<TestCase[]>(loadCases);
  const [results, setResults] = useState<CaseResult[]>([]);
  const [running, setRunning] = useState(false);
  const [policyOptions, setPolicyOptions] = useState<PolicyOptions>(emptyPolicyOptions);
  const [policyOptionsError, setPolicyOptionsError] = useState<string | undefined>();
  const [storageError, setStorageError] = useState<string>();
  const generation = useRef(0);
  const runId = useRef(0);
  const evaluationController = useRef<AbortController | undefined>();
  const policyController = useRef<AbortController | undefined>();

  const invalidate = useCallback((): void => {
    generation.current += 1;
    runId.current += 1;
    evaluationController.current?.abort();
    evaluationController.current = undefined;
    setRunning(false);
    setResults([]);
  }, []);

  const setCases = useCallback(
    (next: TestCase[]): void => {
      invalidate();
      const normalized = next.filter(isTestCase).map(normalizeCase);
      setCasesState(normalized);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        setStorageError(undefined);
      } catch {
        setStorageError(
          "Assertions could not be saved in this browser. They will be lost on reload.",
        );
      }
    },
    [invalidate],
  );

  const loadPolicyOptions = useCallback(async (): Promise<void> => {
    policyController.current?.abort();
    const controller = new AbortController();
    policyController.current = controller;
    setPolicyOptionsError(undefined);
    if (!token) {
      setPolicyOptions(emptyPolicyOptions);
      return;
    }
    try {
      const data = await apiRequest<{ policies?: unknown }>("/policies", {
        signal: controller.signal,
      });
      if (policyController.current !== controller) return;
      if (
        !Array.isArray(data.policies) ||
        !data.policies.every((policy) => {
          if (!policy || typeof policy !== "object") return false;
          const item = policy as Record<string, unknown>;
          return typeof item.permission === "string" && typeof item.resourceType === "string";
        })
      ) {
        throw new Error("The API returned invalid policy suggestions.");
      }
      const actions = new Set<string>();
      const resourceTypes = new Set<string>();
      for (const policy of data.policies as Array<{ permission: string; resourceType: string }>) {
        actions.add(policy.permission);
        resourceTypes.add(policy.resourceType);
      }
      setPolicyOptions({ actions: [...actions], resourceTypes: [...resourceTypes] });
    } catch (requestError) {
      if (controller.signal.aborted || policyController.current !== controller) return;
      setPolicyOptions(emptyPolicyOptions);
      if (requestError instanceof ApiError && requestError.status === 403) {
        setPolicyOptionsError(
          "Policy suggestions require an admin token. Service tokens can still evaluate typed assertions.",
        );
      } else {
        setPolicyOptionsError(errorMessage(requestError));
      }
    }
  }, [token]);

  useEffect(() => {
    invalidate();
    void loadPolicyOptions();
  }, [token, dataRevision, invalidate, loadPolicyOptions]);

  useEffect(() => {
    invalidate();
  }, [modelDsl, invalidate]);

  useEffect(
    () => () => {
      evaluationController.current?.abort();
      policyController.current?.abort();
    },
    [],
  );

  const runAll = useCallback(async (): Promise<void> => {
    const currentRun = ++runId.current;
    const currentGeneration = generation.current;
    evaluationController.current?.abort();
    const controller = new AbortController();
    evaluationController.current = controller;
    const snapshot = cases.map(normalizeCase);
    setRunning(true);
    setResults([]);

    const output: CaseResult[] = [];
    for (const testCase of snapshot) {
      const parsedContext = contextFromCase(testCase);
      if (parsedContext.error) {
        output.push({ error: parsedContext.error });
        continue;
      }
      try {
        const response = await apiRequest<unknown>("/access/v1/evaluation", {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({
            subject: testCase.subject,
            action: testCase.action,
            resource: testCase.resource,
            context: parsedContext.context,
          }),
        });
        if (controller.signal.aborted || runId.current !== currentRun) return;
        if (!isEvaluationResponse(response)) {
          output.push({ error: "The API returned an invalid evaluation response." });
          continue;
        }
        output.push({
          decision: response.decision,
          pass:
            testCase.expected === undefined ? undefined : response.decision === testCase.expected,
        });
      } catch (requestError) {
        if (controller.signal.aborted || runId.current !== currentRun) return;
        output.push({ error: errorMessage(requestError) });
      }
    }
    if (
      runId.current === currentRun &&
      generation.current === currentGeneration &&
      !controller.signal.aborted
    ) {
      setResults(output);
      setRunning(false);
      evaluationController.current = undefined;
    }
  }, [cases]);

  return {
    cases,
    token,
    setCases,
    results,
    running,
    runAll,
    loadPolicyOptions,
    policyOptions,
    policyOptionsError,
    storageError,
  };
}
