import { FormEvent, useEffect, useRef, useState } from "react";
import type { SubjectRef } from "@lazyfga/shared";
import { useModelStore } from "../../store/modelStore";
import { useMatrix } from "./useMatrix";

export function MatrixPanel() {
  const selectedType = useModelStore((state) => state.selectedType);
  const close = useModelStore((state) => state.setSelected);
  if (!selectedType) return null;
  return (
    <MatrixPanelInner key={selectedType} typeName={selectedType} onClose={() => close(null)} />
  );
}

function MatrixPanelInner({ typeName, onClose }: { typeName: string; onClose: () => void }) {
  const matrix = useMatrix(typeName);
  const mutationError = useModelStore((state) => state.mutationError);
  const dialog = useRef<HTMLDialogElement>(null);
  const [roleName, setRoleName] = useState("");
  const [permissionName, setPermissionName] = useState("");
  const [initialRole, setInitialRole] = useState("");
  const grantingRole = matrix.roles.some((role) => role.name === initialRole)
    ? initialRole
    : (matrix.roles[0]?.name ?? "");
  const [renaming, setRenaming] = useState<{ kind: "role" | "permission"; from: string } | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const refsFor = (role: string): SubjectRef[] =>
    matrix.roles.find((item) => item.name === role)?.assignableBy ?? [];
  const hasUser = (role: string) => refsFor(role).some((ref) => ref.kind === "user");
  const hasGroup = (role: string, group: string) =>
    refsFor(role).some((ref) => ref.kind === "group" && ref.group === group);
  const toggleUser = (role: string) => {
    const refs = refsFor(role);
    matrix.setRoleAssignableBy(
      role,
      hasUser(role) ? refs.filter((ref) => ref.kind !== "user") : [...refs, { kind: "user" }],
    );
  };
  const toggleGroup = (role: string, group: string) => {
    const refs = refsFor(role);
    matrix.setRoleAssignableBy(
      role,
      hasGroup(role, group)
        ? refs.filter((ref) => ref.kind !== "group" || ref.group !== group)
        : [...refs, { kind: "group", group, relation: "member" }],
    );
  };
  const submitRole = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (roleName.trim()) {
      matrix.addRole(roleName.trim());
      if (!useModelStore.getState().mutationError) setRoleName("");
    }
  };
  const submitPermission = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (permissionName.trim() && grantingRole) {
      matrix.addPermission(permissionName.trim(), grantingRole);
      if (!useModelStore.getState().mutationError) setPermissionName("");
    }
  };
  const submitRename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!renaming || !renameValue.trim() || renameValue.trim() === renaming.from) return;
    if (renaming.kind === "role") matrix.renameRole(renaming.from, renameValue.trim());
    else matrix.renamePermission(renaming.from, renameValue.trim());
    if (!useModelStore.getState().mutationError) setRenaming(null);
  };
  const startRename = (kind: "role" | "permission", from: string) => {
    setRenaming({ kind, from });
    setRenameValue(from);
  };

  return (
    <dialog
      ref={dialog}
      className="lf-matrix"
      data-testid="matrix-panel"
      onCancel={onClose}
      aria-labelledby="matrix-title"
    >
      <div className="lf-panel-head">
        <div>
          <p className="lf-eyebrow">Resource permissions</p>
          <h2 id="matrix-title">
            <code>{typeName}</code> roles × permissions
          </h2>
        </div>
        <button
          autoFocus
          className="lf-button-ghost"
          data-testid="close-matrix"
          type="button"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <p className="lf-sub">
        Choose which roles grant each permission. Assignment restrictions keep existing conditions
        when you toggle a subject type.
      </p>
      {matrix.readOnly && (
        <p className="lf-callout">
          This advanced model is read-only. Edit its DSL source rather than this matrix.
        </p>
      )}
      {mutationError && (
        <p className="lf-errors" role="alert">
          {mutationError}
        </p>
      )}
      {matrix.errors.length > 0 && (
        <ul className="lf-errors" data-testid="matrix-errors">
          {matrix.errors.map((error, index) => (
            <li key={index}>
              <code>{error.code}</code> {error.message}
            </li>
          ))}
        </ul>
      )}

      <div className="lf-table-wrap">
        <table className="lf-matrix-table">
          <caption>Permission grants for {typeName}</caption>
          <thead>
            <tr>
              <th scope="col">Permission</th>
              {matrix.roles.map((role) => (
                <th key={role.name} scope="col">
                  {role.name}
                </th>
              ))}
              <th scope="col">Manage</th>
            </tr>
          </thead>
          <tbody>
            {matrix.permissions.map((permission) => (
              <tr key={permission.name}>
                <th scope="row">can_{permission.name}</th>
                {matrix.roles.map((role) => (
                  <td key={role.name}>
                    <label className="lf-check-label">
                      <input
                        type="checkbox"
                        data-testid={`cell-${permission.name}-${role.name}`}
                        checked={permission.grantedByRoles.includes(role.name)}
                        disabled={matrix.readOnly}
                        onChange={() => matrix.toggleCell(permission.name, role.name)}
                      />
                      <span className="lf-sr-only">
                        Grant {permission.name} to {role.name}
                      </span>
                    </label>
                  </td>
                ))}
                <td className="lf-row">
                  <button
                    className="lf-button-ghost"
                    data-testid={`rename-perm-${permission.name}`}
                    disabled={matrix.readOnly}
                    type="button"
                    onClick={() => startRename("permission", permission.name)}
                  >
                    Rename
                  </button>
                  <button
                    className="lf-button-danger"
                    data-testid={`remove-perm-${permission.name}`}
                    disabled={matrix.readOnly}
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Remove permission ${permission.name}? This cannot be undone.`,
                        )
                      )
                        matrix.removePermission(permission.name);
                    }}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {matrix.permissions.length === 0 && (
              <tr>
                <td colSpan={matrix.roles.length + 2}>
                  <div className="lf-empty-state">No permissions yet. Add an action below.</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="lf-form-grid">
        <form className="lf-card" onSubmit={submitRole}>
          <label className="lf-field">
            New role
            <input
              data-testid="new-role-name"
              value={roleName}
              onChange={(event) => setRoleName(event.target.value)}
              disabled={matrix.readOnly}
              placeholder="editor"
              required
            />
          </label>
          <button
            className="lf-button-primary"
            data-testid="add-role"
            disabled={matrix.readOnly}
            type="submit"
          >
            Add role
          </button>
        </form>
        <form className="lf-card" onSubmit={submitPermission}>
          <label className="lf-field">
            New permission
            <input
              data-testid="new-permission-name"
              value={permissionName}
              onChange={(event) => setPermissionName(event.target.value)}
              disabled={matrix.readOnly}
              placeholder="publish"
              required
            />
          </label>
          <label className="lf-field">
            Initially granted to
            <select
              value={grantingRole}
              onChange={(event) => setInitialRole(event.target.value)}
              disabled={matrix.readOnly || matrix.roles.length === 0}
              required
            >
              {!matrix.roles.length && <option value="">Add a role first</option>}
              {matrix.roles.map((role) => (
                <option key={role.name} value={role.name}>
                  {role.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="lf-button-primary"
            data-testid="add-permission"
            disabled={matrix.readOnly || !grantingRole}
            type="submit"
          >
            Add permission
          </button>
        </form>
      </div>

      {renaming && (
        <form className="lf-card lf-rename-form" onSubmit={submitRename}>
          <label className="lf-field">
            Rename {renaming.kind} <code>{renaming.from}</code>
            <input
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              disabled={matrix.readOnly}
              required
            />
          </label>
          <div className="lf-actions">
            <button className="lf-button-primary" type="submit" disabled={matrix.readOnly}>
              Save name
            </button>
            <button className="lf-button-ghost" type="button" onClick={() => setRenaming(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <section className="lf-roles-editor">
        <h3>Who can receive each role</h3>
        {matrix.roles.length === 0 ? (
          <div className="lf-empty-state">Add a role to define direct assignments.</div>
        ) : (
          matrix.roles.map((role) => (
            <div key={role.name} className="lf-role-row" data-testid={`role-${role.name}`}>
              <strong>{role.name}</strong>
              <label>
                <input
                  type="checkbox"
                  checked={hasUser(role.name)}
                  disabled={matrix.readOnly}
                  onChange={() => toggleUser(role.name)}
                />{" "}
                user
              </label>
              {matrix.groups.map((group) => (
                <label key={group}>
                  <input
                    type="checkbox"
                    checked={hasGroup(role.name, group)}
                    disabled={matrix.readOnly}
                    onChange={() => toggleGroup(role.name, group)}
                  />{" "}
                  {group}#member
                </label>
              ))}
              <button
                className="lf-button-ghost"
                disabled={matrix.readOnly}
                type="button"
                onClick={() => startRename("role", role.name)}
              >
                Rename
              </button>
              <button
                className="lf-button-danger"
                data-testid={`remove-role-${role.name}`}
                disabled={matrix.readOnly}
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Remove role ${role.name}? Its permission grants will be removed.`,
                    )
                  )
                    matrix.removeRole(role.name);
                }}
              >
                Remove
              </button>
            </div>
          ))
        )}
      </section>

      {matrix.parents.length > 0 && (
        <section className="lf-inherit-editor">
          <h3>Inherit permissions from parents</h3>
          {matrix.permissions.map((permission) => (
            <div key={permission.name} className="lf-inherit-row">
              <span>can_{permission.name}</span>
              {matrix.parents.map((parent) => (
                <label key={parent.relationName}>
                  <input
                    type="checkbox"
                    data-testid={`inherit-${permission.name}-${parent.relationName}`}
                    checked={permission.inheritFromParents.includes(parent.relationName)}
                    disabled={matrix.readOnly}
                    onChange={() => matrix.toggleInherit(permission.name, parent.relationName)}
                  />{" "}
                  from {parent.relationName} [{parent.parentTypes.join(", ")}]
                </label>
              ))}
            </div>
          ))}
        </section>
      )}
    </dialog>
  );
}
