import { create } from "zustand";
import type { User } from "@heear/shared";

export type ActivityMode = "explore" | "review" | "heal" | "amplify";

export interface SelectedNode {
  type: "value_stream" | "business_capability" | "operational_capability" | "business_process";
  id: string;
}

interface AppState {
  user: User | null;
  setUser: (user: User) => void;

  activeMode: ActivityMode;
  setActiveMode: (mode: ActivityMode) => void;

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

  theme: "dark" | "light";
  toggleTheme: () => void;
}

// Initialize theme from localStorage
function getInitialTheme(): "dark" | "light" {
  try {
    const stored = localStorage.getItem("heear-theme");
    if (stored === "light") {
      document.documentElement.classList.add("theme-light");
      return "light";
    }
  } catch {
    // localStorage may be unavailable (SSR, private browsing, etc.)
  }
  return "dark";
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),

  activeMode: "explore",
  setActiveMode: (mode) =>
    set(() => {
      const navigatorMode: "queue" | "hierarchy" =
        mode === "review" ? "queue"
        : "hierarchy";
      return { activeMode: mode, navigatorMode };
    }),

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

  theme: getInitialTheme(),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "dark" ? "light" : "dark";
      if (next === "light") {
        document.documentElement.classList.add("theme-light");
      } else {
        document.documentElement.classList.remove("theme-light");
      }
      try {
        localStorage.setItem("heear-theme", next);
      } catch {
        // localStorage may be unavailable
      }
      return { theme: next };
    }),
}));
