import { create } from "zustand";
import type { User } from "@heear/shared";

interface AppState {
  user: User | null;
  setUser: (user: User) => void;

  navigatorMode: "queue" | "hierarchy";
  setNavigatorMode: (mode: "queue" | "hierarchy") => void;

  activeOcId: string | null;
  setActiveOcId: (id: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),

  navigatorMode: "queue",
  setNavigatorMode: (mode) => set({ navigatorMode: mode }),

  activeOcId: null,
  setActiveOcId: (id) => set({ activeOcId: id }),
}));
