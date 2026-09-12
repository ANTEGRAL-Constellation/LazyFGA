import { create } from "zustand";

export interface Highlight {
  nodes: string[];
  edges: string[];
}

const EMPTY_HIGHLIGHT: Highlight = { nodes: [], edges: [] };

interface ExplainStore {
  highlight: Highlight;
  owner: string | null;
  setHighlight(owner: string, highlight: Highlight): void;
  clearHighlight(owner: string): void;
}

/** Evaluation paths highlight model nodes and edges without coupling the model store to PDP state. */
export const useExplainStore = create<ExplainStore>((set) => ({
  highlight: EMPTY_HIGHLIGHT,
  owner: null,
  setHighlight: (owner, highlight) => set({ owner, highlight }),
  clearHighlight: (owner) =>
    set((state) => (state.owner === owner ? { owner: null, highlight: EMPTY_HIGHLIGHT } : state)),
}));
