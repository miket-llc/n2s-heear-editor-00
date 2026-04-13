import { useEffect, useRef } from "react";

/**
 * R-05 — Keyboard shortcut handler for the Review Workspace.
 *
 * Pauses whenever focus is inside an editable text target so the
 * reviewer can type a flag note or edit inline content without the
 * single-letter shortcuts capturing characters. Gated off entirely in
 * read-only mode (impersonation, no assignment, mutation in flight).
 *
 * The shift variants of `j`/`k` include confirmed fields in the
 * traversal — the default skips them.
 */

export type ReviewKeyAction =
  | { type: "next"; includeConfirmed: boolean }
  | { type: "prev"; includeConfirmed: boolean }
  | { type: "confirm" }
  | { type: "flag" }
  | { type: "unmark" }
  | { type: "resolve" }
  | { type: "nextOc" }
  | { type: "prevOc" }
  | { type: "markDone" }
  | { type: "toggleHelp" }
  | { type: "escape" };

interface Options {
  /**
   * When false, shortcuts are ignored. Drives the impersonation /
   * read-only gate and lets parents temporarily disable the handler
   * (e.g., while a modal owns focus).
   */
  enabled: boolean;
  onAction: (action: ReviewKeyAction) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function useReviewWorkspaceKeys({ enabled, onAction }: Options) {
  // Stable ref to the latest callback so we don't have to re-register
  // the window listener on every render (the callback identity changes
  // on every workspace render because of closed-over state).
  const cbRef = useRef(onAction);
  cbRef.current = onAction;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      // Ignore modifier combos — we only want bare single-key presses.
      // (Shift alone is allowed for J/K shift variants.)
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const action = resolveAction(e);
      if (!action) return;
      e.preventDefault();
      cbRef.current(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

function resolveAction(e: KeyboardEvent): ReviewKeyAction | null {
  const k = e.key;
  if (k === "j" || k === "ArrowDown") {
    return { type: "next", includeConfirmed: false };
  }
  if (k === "J") {
    return { type: "next", includeConfirmed: true };
  }
  if (k === "k" || k === "ArrowUp") {
    return { type: "prev", includeConfirmed: false };
  }
  if (k === "K") {
    return { type: "prev", includeConfirmed: true };
  }
  if (k === "c") return { type: "confirm" };
  if (k === "f") return { type: "flag" };
  if (k === "u") return { type: "unmark" };
  if (k === "r") return { type: "resolve" };
  if (k === "n") return { type: "nextOc" };
  if (k === "p") return { type: "prevOc" };
  if (k === "d") return { type: "markDone" };
  if (k === "?") return { type: "toggleHelp" };
  if (k === "Escape") return { type: "escape" };
  return null;
}
