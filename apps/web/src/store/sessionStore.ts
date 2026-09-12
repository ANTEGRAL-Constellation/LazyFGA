import { create } from "zustand";

interface SessionStore {
  token: string;
  dataRevision: number;
  modelRevision: number;
  invalidateData(path: string): void;
  setToken(token: string): void;
}

/** Credentials live only in this tab's memory. Never persist bearer tokens. */
export const useSessionStore = create<SessionStore>((set) => ({
  token: "",
  dataRevision: 0,
  modelRevision: 0,
  invalidateData: (path) =>
    set((state) => ({
      dataRevision: state.dataRevision + 1,
      modelRevision: state.modelRevision + (path === "/model" ? 1 : 0),
    })),
  setToken: (token) => set({ token: token.trim() }),
}));
