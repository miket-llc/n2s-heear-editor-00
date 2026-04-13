import { create } from "zustand";

export type ActivityMode = "explore" | "review" | "heal" | "amplify";

export interface SelectedNode {
  type: "value_stream" | "business_capability" | "operational_capability" | "business_process";
  id: string;
}

/**
 * R-05 — Focused field in the Review Workspace. The workspace's keyboard
 * handler reads this to know which field `c`/`f`/`u`/`r` act on; the
 * ContentBlock reads it to render the focus ring. A single source of truth
 * keeps the click path and the keyboard path aligned.
 */
export interface ReviewCursor {
  entity_type: "business_process" | "configuration_item" | "delivery_readiness_checkpoint";
  entity_id: string;
  field_name: string;
  bp_id: string;
}

interface AppState {
  // R-02: user lives in TanStack Query (`useCurrentUser`), not here. Avoids
  // a stale duplicate when impersonation flips identity mid-session.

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

  // R-05 — Review Workspace focused-field cursor
  reviewCursor: ReviewCursor | null;
  setReviewCursor: (cursor: ReviewCursor | null) => void;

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

  reviewCursor: null,
  setReviewCursor: (cursor) => set({ reviewCursor: cursor }),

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
