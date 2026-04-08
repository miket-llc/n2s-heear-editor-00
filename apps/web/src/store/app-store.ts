import { create } from "zustand";
import type { User } from "@heear/shared";

export interface SelectedNode {
  type: "value_stream" | "business_capability" | "operational_capability" | "business_process";
  id: string;
}

interface AppState {
  user: User | null;
  setUser: (user: User) => void;

  navigatorMode: "queue" | "hierarchy";
  setNavigatorMode: (mode: "queue" | "hierarchy") => void;

  // Legacy — kept for backwards compat with queue navigator and URL routing
  activeOcId: string | null;
  setActiveOcId: (id: string | null) => void;

  // New: any node type can be selected
  selectedNode: SelectedNode | null;
  setSelectedNode: (node: SelectedNode | null) => void;

  navigatorWidth: number;
  setNavigatorWidth: (width: number) => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),

  navigatorMode: "queue",
  setNavigatorMode: (mode) => set({ navigatorMode: mode }),

  activeOcId: null,
  setActiveOcId: (id) => set({ activeOcId: id }),

  selectedNode: null,
  setSelectedNode: (node) => set({
    selectedNode: node,
    // Keep activeOcId in sync when an OC is selected
    activeOcId: node?.type === "operational_capability" ? node.id : undefined,
  }),

  navigatorWidth: 300,
  setNavigatorWidth: (width) => set({ navigatorWidth: width }),
}));
