import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { DslPanel } from "./features/model-canvas/DslPanel";
import { ModelCanvas } from "./features/model-canvas/ModelCanvas";
import { ExplainPanel } from "./features/explain/ExplainPanel";
import { MatrixPanel } from "./features/permission-matrix/MatrixPanel";
import { ConditionBuilderPanel } from "./features/condition-builder/ConditionBuilderPanel";
import { AuditPanel } from "./features/audit/AuditPanel";
import { PlaygroundPanel } from "./features/playground/PlaygroundPanel";
import { GrantsPanel } from "./features/grants/GrantsPanel";
import { PublishPanel } from "./features/publish/PublishPanel";
import { apiRequest, errorMessage } from "./lib/api";
import { useModelStore } from "./store/modelStore";
import { useSessionStore } from "./store/sessionStore";

const pages = {
  studio: {
    title: "Model studio",
    description: "Design the relationships that power your permissions.",
    icon: "model",
    group: "Design",
  },
  conditions: {
    title: "Conditions",
    description: "Add context-aware rules to your authorization model.",
    icon: "condition",
    group: "Design",
  },
  playground: {
    title: "Playground",
    description: "Test access decisions. Understand every allow and deny.",
    icon: "play",
    group: "Validate",
  },
  relationships: {
    title: "Relationships",
    description: "Manage who has access to what, one relationship at a time.",
    icon: "relations",
    group: "Operate",
  },
  activity: {
    title: "Activity",
    description: "An auditable history of changes to your control plane.",
    icon: "activity",
    group: "Operate",
  },
  publish: {
    title: "Publish & policies",
    description: "Move from a local model to enforceable authorization.",
    icon: "publish",
    group: "Operate",
  },
} as const;
type Page = keyof typeof pages;

function readPage(): Page {
  const hash = window.location.hash.slice(1);
  return Object.hasOwn(pages, hash) ? (hash as Page) : "studio";
}

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    model: (
      <>
        <rect x="3" y="3" width="6" height="6" rx="1.5" />
        <rect x="15" y="15" width="6" height="6" rx="1.5" />
        <path d="M6 9v9h9M9 6h9v9" />
      </>
    ),
    condition: (
      <>
        <path d="M4 7h16M4 17h16" />
        <circle cx="9" cy="7" r="3" />
        <circle cx="15" cy="17" r="3" />
      </>
    ),
    play: (
      <>
        <path d="m9 5 11 7-11 7V5Z" />
        <path d="M4 5v14" />
      </>
    ),
    relations: (
      <>
        <circle cx="6" cy="7" r="3" />
        <circle cx="18" cy="17" r="3" />
        <path d="M9 7h5a4 4 0 0 1 4 4v3M6 10v4a3 3 0 0 0 3 3h6" />
      </>
    ),
    activity: (
      <>
        <path d="M5 4h14v16H5zM9 8h6M9 12h6M9 16h3" />
      </>
    ),
    publish: (
      <>
        <path d="M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6" />
      </>
    ),
    connection: (
      <>
        <path d="m8 3 2 4m6-4-2 4M7 7h10v4a5 5 0 0 1-10 0V7Zm5 9v5" />
      </>
    ),
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    check: <path d="m5 12 4 4L19 6" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

class WorkspaceBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  override state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  override render() {
    if (this.state.error)
      return (
        <div className="lf-empty-state" role="alert">
          <h2>This workspace could not render</h2>
          <p>
            Your saved local model is not removed. Reload the application to recover, or switch to
            another workspace.
          </p>
          <button onClick={() => window.location.reload()}>Reload application</button>
        </div>
      );
    return this.props.children;
  }
}

export function App() {
  const [page, setPage] = useState<Page>(readPage);
  const [visited, setVisited] = useState<Set<Page>>(() => new Set([readPage(), "studio"]));
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [health, setHealth] = useState<"checking" | "online" | "offline">("checking");
  const [healthError, setHealthError] = useState("");
  const token = useSessionStore((s) => s.token);
  const ir = useModelStore((s) => s.ir);
  const errors = useModelStore((s) => s.errors);
  const compileError = useModelStore((s) => s.compileError);
  const readOnly = useModelStore((s) => s.readOnly);
  const healthRequest = useRef(0);

  async function checkHealth() {
    const request = ++healthRequest.current;
    setHealth("checking");
    setHealthError("");
    try {
      const data = await apiRequest<{ status: string; storeReady: boolean }>("/healthz");
      if (request !== healthRequest.current) return;
      if (data.status !== "ok" || !data.storeReady)
        throw new Error(
          "The API is running, but its database or authorization store is not ready.",
        );
      setHealth("online");
    } catch (error) {
      if (request !== healthRequest.current) return;
      setHealth("offline");
      setHealthError(errorMessage(error));
    }
  }

  useEffect(() => {
    const navigate = () => {
      const next = readPage();
      setPage(next);
      setVisited((prev) => new Set([...prev, next]));
      useModelStore.getState().setSelected(null);
    };
    window.addEventListener("hashchange", navigate);
    void checkHealth();
    return () => {
      window.removeEventListener("hashchange", navigate);
      healthRequest.current++;
    };
  }, []);
  useEffect(() => {
    document.title = `${pages[page].title} · lazyFGA`;
    window.scrollTo(0, 0);
  }, [page]);

  const permissionCount = ir.resources.reduce(
    (count, resource) => count + resource.permissions.length,
    0,
  );
  const relationCount = ir.resources.reduce(
    (count, resource) =>
      count + resource.parents.reduce((total, parent) => total + parent.parentTypes.length, 0),
    0,
  );

  return (
    <div className="lf-app">
      <a
        className="lf-skip-link"
        href="#workspace-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("workspace-content")?.focus();
        }}
      >
        Skip to workspace
      </a>
      <aside className="lf-navigation">
        <a className="lf-brand" href="#studio" aria-label="lazyFGA home">
          <span className="lf-brand-mark">
            <Icon name="model" size={22} />
          </span>
          <strong>
            lazy<span>FGA</span>
          </strong>
          <span className="lf-brand-tag">STUDIO</span>
        </a>
        <div className="lf-workspace-label">
          <span className="lf-workspace-avatar">L</span>
          <div>
            <strong>Local workspace</strong>
            <span>Authorization control plane</span>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {["Design", "Validate", "Operate"].map((group) => (
            <div className="lf-nav-group" key={group}>
              <p className="lf-nav-label">{group}</p>
              {(Object.entries(pages) as [Page, (typeof pages)[Page]][])
                .filter(([, item]) => item.group === group)
                .map(([id, item]) => (
                  <a
                    key={id}
                    href={`#${id}`}
                    className={`lf-nav-item ${page === id ? "is-active" : ""}`}
                    aria-current={page === id ? "page" : undefined}
                  >
                    <Icon name={item.icon} />
                    <span>{item.title}</span>
                    {page === id && <span className="lf-nav-active-dot" />}
                  </a>
                ))}
            </div>
          ))}
        </nav>
        <div className="lf-nav-bottom">
          <div className="lf-local-note">
            <Icon name="check" size={16} />
            <div>
              <strong>Your infrastructure. Your rules.</strong>
              <p>Visual-first authorization, powered by OpenFGA.</p>
            </div>
          </div>
          <button className="lf-connection-button" onClick={() => setConnectionOpen(true)}>
            <span className={`lf-health-dot ${health}`} />
            <span>
              {health === "online"
                ? "API online"
                : health === "checking"
                  ? "Checking API"
                  : "API unavailable"}
            </span>
            <Icon name="connection" size={16} />
          </button>
        </div>
      </aside>
      <div className="lf-workspace">
        <header className="lf-topbar">
          <div className="lf-breadcrumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>{pages[page].title}</strong>
          </div>
          <button className="lf-button-ghost" onClick={() => setConnectionOpen(true)}>
            <Icon name="connection" size={16} />
            <span>Connection</span>
            <span className={`lf-health-dot ${token ? "online" : ""}`} />
          </button>
        </header>
        <main className="lf-workspace-main" id="workspace-content" tabIndex={-1}>
          <div className="lf-page-heading">
            <div>
              <p className="lf-eyebrow">AUTHORIZATION WORKSPACE</p>
              <h1>{pages[page].title}</h1>
              <p>{pages[page].description}</p>
            </div>
            {page === "studio" && (
              <a className="lf-button lf-button-primary" href="#publish">
                <Icon name="publish" size={16} />
                Publish model
              </a>
            )}
          </div>
          {!token && (
            <div className="lf-session-notice">
              <span>
                <strong>Start with your model.</strong> Design locally without a connection. Add a
                token to publish, test access, and manage relationships.
              </span>
              <button className="lf-button-ghost" onClick={() => setConnectionOpen(true)}>
                Connect API <Icon name="arrow" size={15} />
              </button>
            </div>
          )}
          <div className="lf-page-content">
            <div className="lf-studio-page" hidden={page !== "studio"}>
              <WorkspaceBoundary>
                <div className="lf-model-summary">
                  <div>
                    <span className="lf-badge">LOCAL DRAFT</span>
                    <span>{readOnly ? "Advanced model · read-only" : "Visual model"}</span>
                  </div>
                  <div className="lf-model-stats">
                    <span>
                      <strong>{ir.resources.length}</strong> resources
                    </span>
                    <span>
                      <strong>{ir.groups.length}</strong> groups
                    </span>
                    <span>
                      <strong>{permissionCount}</strong> permissions
                    </span>
                    <span
                      className={`lf-validation-state ${errors.length || compileError ? "invalid" : ""}`}
                    >
                      {errors.length || compileError ? (
                        "Needs attention"
                      ) : (
                        <>
                          <Icon name="check" size={14} />
                          Valid model
                        </>
                      )}
                    </span>
                  </div>
                </div>
                <div className="lf-studio-grid">
                  <div className="lf-canvas-card">
                    <div className="lf-canvas-card-head">
                      <span>
                        <Icon name="model" size={16} />
                        <strong>Relationship graph</strong>
                      </span>
                      <span>
                        {relationCount} inheritance {relationCount === 1 ? "link" : "links"}
                      </span>
                    </div>
                    <ModelCanvas active={page === "studio"} />
                    <div className="lf-canvas-caption">
                      <span>
                        <i className="lf-legend-resource" />
                        Resource <i className="lf-legend-group" />
                        Group
                      </span>
                      <span>Select a resource to edit permissions</span>
                    </div>
                  </div>
                  <DslPanel />
                </div>
                <MatrixPanel />
              </WorkspaceBoundary>
            </div>
            {visited.has("conditions") && (
              <div hidden={page !== "conditions"}>
                <WorkspaceBoundary>
                  <ConditionBuilderPanel />
                </WorkspaceBoundary>
              </div>
            )}
            {visited.has("playground") && (
              <div hidden={page !== "playground"}>
                <WorkspaceBoundary>
                  <div className="lf-evaluation-layout">
                    <PlaygroundPanel />
                    <ExplainPanel />
                  </div>
                </WorkspaceBoundary>
              </div>
            )}
            {visited.has("relationships") && (
              <div hidden={page !== "relationships"}>
                <WorkspaceBoundary>
                  <GrantsPanel />
                </WorkspaceBoundary>
              </div>
            )}
            {visited.has("activity") && (
              <div hidden={page !== "activity"}>
                <WorkspaceBoundary>
                  <AuditPanel />
                </WorkspaceBoundary>
              </div>
            )}
            {visited.has("publish") && (
              <div hidden={page !== "publish"}>
                <WorkspaceBoundary>
                  <PublishPanel active={page === "publish"} />
                </WorkspaceBoundary>
              </div>
            )}
          </div>
          <footer className="lf-workspace-footer">
            <span>
              lazyFGA <span className="lf-footer-dot">·</span> OpenFGA authorization studio
            </span>
            <span>Local drafts are separate from published models</span>
          </footer>
        </main>
      </div>
      {connectionOpen && (
        <ConnectionDialog
          health={health}
          healthError={healthError}
          checkHealth={checkHealth}
          onClose={() => setConnectionOpen(false)}
        />
      )}
    </div>
  );
}

function ConnectionDialog({
  health,
  healthError,
  checkHealth,
  onClose,
}: {
  health: string;
  healthError: string;
  checkHealth(): Promise<void>;
  onClose(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const token = useSessionStore((s) => s.token);
  const setToken = useSessionStore((s) => s.setToken);
  const [draft, setDraft] = useState(token);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="lf-dialog"
      ref={dialog}
      onCancel={onClose}
      onClose={onClose}
      aria-labelledby="connection-title"
    >
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">WORKSPACE SETTINGS</p>
          <h2 id="connection-title">Connection settings</h2>
        </div>
        <button
          className="lf-button-ghost"
          aria-label="Close connection settings"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <p className="lf-muted">
        Connect to your self-hosted control plane. Model design works offline; operational actions
        require an API token.
      </p>
      <div className="lf-connection-status">
        <span className={`lf-health-dot ${health}`} />
        <strong>
          {health === "online"
            ? "API is ready"
            : health === "checking"
              ? "Checking API…"
              : "API unavailable"}
        </strong>
        <code>/api</code>
        <button disabled={health === "checking"} onClick={() => void checkHealth()}>
          Check API
        </button>
      </div>
      {healthError && (
        <p className="lf-errors" role="alert">
          {healthError}
        </p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setToken(draft);
          onClose();
        }}
      >
        <label className="lf-field">
          Bearer token
          <input
            autoFocus
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Paste an admin or service token"
          />
        </label>
        <p className="lf-muted lf-small">
          Admin tokens can publish models and manage access. Service tokens can only evaluate
          access. Tokens stay in memory for this tab and are cleared on reload.
        </p>
        <div className="lf-dialog-actions">
          {token && (
            <button
              type="button"
              className="lf-button-danger"
              onClick={() => {
                setToken("");
                onClose();
              }}
            >
              Clear token
            </button>
          )}
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="lf-button-primary" type="submit">
            Save connection
          </button>
        </div>
      </form>
    </dialog>
  );
}
