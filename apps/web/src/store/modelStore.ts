import {
  addCondition as opAddCondition,
  addGroup as opAddGroup,
  addPermission as opAddPermission,
  addResource as opAddResource,
  addRole as opAddRole,
  connectParent as opConnectParent,
  disconnectParent as opDisconnectParent,
  removeCondition as opRemoveCondition,
  removePermission as opRemovePermission,
  removeRole as opRemoveRole,
  removeType as opRemoveType,
  renameCondition as opRenameCondition,
  renamePermission as opRenamePermission,
  renameRole as opRenameRole,
  setAssignmentCondition as opSetAssignmentCondition,
  setRoleAssignableBy as opSetRoleAssignableBy,
  toggleCell as opToggleCell,
  toggleInherit as opToggleInherit,
  updateCondition as opUpdateCondition,
  validateModelIR,
  type ConditionDef,
  type ModelIR,
  type SubjectRef,
  type ValidationError,
} from "@lazyfga/shared";
import { docFolderTeamIR } from "@lazyfga/shared/fixtures";
import { compileIrToDsl, parseDslToIr, type Coverage } from "@lazyfga/compiler";
import { create } from "zustand";

export interface XY {
  x: number;
  y: number;
}

interface DerivedState {
  ir: ModelIR;
  dsl: string;
  errors: ValidationError[];
  coverage: Coverage | null;
  readOnly: boolean;
  compileError: string | null;
  importError: string | null;
  mutationError: string | null;
  storageError: string | null;
}

export interface ModelStore extends DerivedState {
  positions: Record<string, XY>;
  selectedType: string | null;
  setSelected(name: string | null): void;
  setPosition(id: string, pos: XY): void;
  addResource(name: string): void;
  addGroup(name: string): void;
  renameResource(from: string, to: string): void;
  removeType(name: string): void;
  connectParent(child: string, parent: string, relationName?: string): void;
  disconnectParent(child: string, relationName: string, parentType?: string): void;
  toggleCell(type: string, permission: string, role: string): void;
  addRole(type: string, name: string): void;
  removeRole(type: string, name: string): void;
  renameRole(type: string, from: string, to: string): void;
  setRoleAssignableBy(type: string, role: string, refs: SubjectRef[]): void;
  addPermission(type: string, name: string, role: string): void;
  removePermission(type: string, name: string): void;
  renamePermission(type: string, from: string, to: string): void;
  toggleInherit(type: string, permission: string, parentRelation: string): void;
  addCondition(def: ConditionDef): void;
  updateCondition(name: string, def: ConditionDef): void;
  removeCondition(name: string): void;
  setAssignmentCondition(
    type: string,
    role: string,
    subjectIndex: number,
    condition: string | null,
  ): void;
  loadFromDsl(dsl: string): void;
  resetTo(ir: ModelIR): void;
}

const DRAFT_KEY = "lazyfga.model-draft.v1";
const layout = (i: number): XY => ({ x: 60 + (i % 3) * 260, y: 80 + Math.floor(i / 3) * 190 });

function ensurePositions(ir: ModelIR, prev: Record<string, XY>): Record<string, XY> {
  const names = [...ir.groups.map((g) => g.name), ...ir.resources.map((r) => r.name)];
  return Object.fromEntries(
    names.map((name, index) => {
      const position = prev[name];
      return [
        name,
        position && Number.isFinite(position.x) && Number.isFinite(position.y)
          ? position
          : layout(index),
      ];
    }),
  );
}

function renameResource(ir: ModelIR, from: string, to: string): ModelIR {
  if (
    !to ||
    from === to ||
    !ir.resources.some((resource) => resource.name === from) ||
    ir.resources.some((resource) => resource.name === to) ||
    ir.groups.some((group) => group.name === to)
  ) {
    return ir;
  }
  const next = JSON.parse(JSON.stringify(ir)) as ModelIR;
  for (const resource of next.resources) {
    if (resource.name === from) resource.name = to;
    for (const parent of resource.parents) {
      parent.parentTypes = parent.parentTypes.map((parentType) =>
        parentType === from ? to : parentType,
      );
    }
  }
  return next;
}

function validationMessage(errors: ValidationError[]): string {
  return errors
    .slice(0, 2)
    .map((error) => `${error.path}: ${error.message}`)
    .join(" ");
}

function recompute(ir: ModelIR): Pick<DerivedState, "dsl" | "errors" | "compileError"> {
  const errors = validateModelIR(ir);
  if (errors.length > 0) {
    return {
      dsl: "",
      errors,
      compileError: "This change would create an invalid model: " + validationMessage(errors),
    };
  }
  try {
    return { dsl: compileIrToDsl(ir).dsl, errors, compileError: null };
  } catch (error) {
    return { dsl: "", errors, compileError: `Could not compile this model: ${String(error)}` };
  }
}

type StoredDraft = {
  version: 1;
  dsl: string;
  ir?: ModelIR;
  readOnly?: boolean;
  positions?: Record<string, XY>;
};

function restoreDraft(): {
  ir: ModelIR;
  dsl: string;
  coverage: Coverage | null;
  readOnly: boolean;
  positions: Record<string, XY>;
  storageError: string | null;
} {
  const fallback = {
    ir: docFolderTeamIR,
    dsl: recompute(docFolderTeamIR).dsl,
    coverage: null,
    readOnly: false,
    positions: ensurePositions(docFolderTeamIR, {}),
    storageError: null,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as StoredDraft;
    if (saved.version !== 1 || typeof saved.dsl !== "string")
      throw new Error("saved draft has an unsupported format");
    // Visual authoring can express nested conditions beyond the DSL import subset.
    // Restore its validated IR directly instead of making a lossy DSL round trip.
    const visual = saved.readOnly === false && saved.ir ? recompute(saved.ir) : null;
    if (visual && (visual.errors.length || visual.compileError))
      throw new Error("saved visual draft is no longer valid");
    const parsed = visual ? null : parseDslToIr(saved.dsl);
    const ir = visual ? saved.ir! : parsed?.ir;
    if (!ir) throw new Error("saved draft is no longer valid");
    const readOnly = parsed ? !parsed.coverage.fullyRepresentable : false;
    const compiled = readOnly ? null : (visual ?? recompute(ir));
    if (compiled && (compiled.errors.length || compiled.compileError))
      throw new Error("saved draft is no longer valid");
    return {
      ir,
      dsl: compiled?.dsl ?? saved.dsl,
      coverage: parsed?.coverage ?? null,
      readOnly,
      positions: ensurePositions(ir, saved.positions ?? {}),
      storageError: null,
    };
  } catch (error) {
    return { ...fallback, storageError: `Local draft recovery failed: ${String(error)}` };
  }
}

const initial = restoreDraft();

function saveDraft(
  state: Pick<ModelStore, "ir" | "dsl" | "positions" | "readOnly">,
): string | null {
  if (typeof window === "undefined") return null;
  try {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: 1,
        dsl: state.dsl,
        ir: state.readOnly ? undefined : state.ir,
        readOnly: state.readOnly,
        positions: state.positions,
      } satisfies StoredDraft),
    );
    return null;
  } catch (error) {
    return `Local draft could not be saved: ${String(error)}`;
  }
}

export const useModelStore = create<ModelStore>((set, get) => {
  const apply = (
    mutate: (ir: ModelIR) => ModelIR,
    previousPositions?: Record<string, XY>,
  ): void => {
    const state = get();
    if (state.readOnly) {
      set({
        mutationError: "This model contains advanced DSL and is read-only in the visual editor.",
      });
      return;
    }
    const ir = mutate(state.ir);
    if (ir === state.ir) {
      set({
        mutationError:
          "No change was made. Names must be unique and refer to existing model types.",
      });
      return;
    }
    const derived = recompute(ir);
    if (derived.errors.length > 0 || derived.compileError) {
      set({ mutationError: derived.compileError ?? "This change would create an invalid model." });
      return;
    }
    const positions = ensurePositions(ir, previousPositions ?? state.positions);
    const storageError = saveDraft({ ir, dsl: derived.dsl, positions, readOnly: false });
    set({ ir, ...derived, positions, mutationError: null, storageError });
  };

  return {
    ...initial,
    errors: initial.readOnly ? [] : validateModelIR(initial.ir),
    compileError: null,
    importError: null,
    mutationError: null,
    selectedType: null,
    setSelected: (name) => set({ selectedType: name }),
    setPosition: (id, pos) => {
      const positions = { ...get().positions, [id]: pos };
      const storageError = saveDraft({ ...get(), positions });
      set({ positions, storageError });
    },
    addResource: (name) => apply((ir) => opAddResource(ir, name)),
    addGroup: (name) => apply((ir) => opAddGroup(ir, name)),
    renameResource: (from, to) => {
      const state = get();
      const position = state.positions[from];
      apply(
        (ir) => renameResource(ir, from, to),
        position ? { ...state.positions, [to]: position } : undefined,
      );
      if (!get().mutationError && get().selectedType === from) {
        set({ selectedType: to });
      }
    },
    removeType: (name) => {
      apply((ir) => opRemoveType(ir, name));
      if (get().selectedType === name) set({ selectedType: null });
    },
    connectParent: (child, parent, relationName) =>
      apply((ir) => opConnectParent(ir, child, parent, relationName)),
    disconnectParent: (child, relationName, parentType) =>
      apply((ir) => opDisconnectParent(ir, child, relationName, parentType)),
    toggleCell: (type, permission, role) => apply((ir) => opToggleCell(ir, type, permission, role)),
    addRole: (type, name) => apply((ir) => opAddRole(ir, type, name)),
    removeRole: (type, name) => apply((ir) => opRemoveRole(ir, type, name)),
    renameRole: (type, from, to) => apply((ir) => opRenameRole(ir, type, from, to)),
    setRoleAssignableBy: (type, role, refs) =>
      apply((ir) => opSetRoleAssignableBy(ir, type, role, refs)),
    addPermission: (type, name, role) =>
      apply((ir) => {
        const next = opAddPermission(ir, type, name);
        return next === ir ? ir : opToggleCell(next, type, name, role);
      }),
    removePermission: (type, name) => apply((ir) => opRemovePermission(ir, type, name)),
    renamePermission: (type, from, to) => apply((ir) => opRenamePermission(ir, type, from, to)),
    toggleInherit: (type, permission, parentRelation) =>
      apply((ir) => opToggleInherit(ir, type, permission, parentRelation)),
    addCondition: (def) => apply((ir) => opAddCondition(ir, def)),
    updateCondition: (name, def) =>
      apply((ir) => {
        const renamed = name === def.name ? ir : opRenameCondition(ir, name, def.name);
        if (name !== def.name && renamed === ir) return ir;
        return opUpdateCondition(renamed, def.name, def);
      }),
    removeCondition: (name) => apply((ir) => opRemoveCondition(ir, name)),
    setAssignmentCondition: (type, role, subjectIndex, condition) =>
      apply((ir) => opSetAssignmentCondition(ir, type, role, subjectIndex, condition)),
    resetTo: (ir) => {
      const derived = recompute(ir);
      if (derived.errors.length > 0 || derived.compileError) {
        set({ mutationError: derived.compileError ?? "The selected draft is invalid." });
        return;
      }
      const positions = ensurePositions(ir, {});
      const storageError = saveDraft({ ir, dsl: derived.dsl, positions, readOnly: false });
      set({
        ir,
        ...derived,
        importError: null,
        coverage: null,
        readOnly: false,
        positions,
        selectedType: null,
        mutationError: null,
        storageError,
      });
    },
    loadFromDsl: (dslText) => {
      const { ir, coverage } = parseDslToIr(dslText);
      if (!ir) {
        set({
          importError:
            coverage.parseError ?? "Could not parse this DSL. Your current draft was not changed.",
        });
        return;
      }
      const readOnly = !coverage.fullyRepresentable;
      const errors = readOnly ? [] : validateModelIR(ir);
      if (errors.length > 0) {
        set({
          importError: `Imported DSL is not a valid editable model: ${validationMessage(errors)}`,
        });
        return;
      }
      const compiled = readOnly ? null : recompute(ir);
      if (compiled?.compileError) {
        set({ importError: compiled.compileError });
        return;
      }
      const dsl = compiled?.dsl ?? dslText;
      const positions = ensurePositions(ir, {});
      const storageError = saveDraft({ ir, dsl, positions, readOnly });
      set({
        ir,
        coverage,
        readOnly,
        errors,
        dsl,
        compileError: null,
        importError: null,
        positions,
        selectedType: null,
        mutationError: null,
        storageError,
      });
    },
  };
});
