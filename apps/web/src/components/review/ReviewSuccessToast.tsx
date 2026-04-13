import { useEffect } from "react";

/**
 * R-05 — Single-slot transient feedback toast for the Review Workspace.
 * Renders bottom-right, auto-dismisses after ~1.8s, and is replaced in
 * place by the next action. This is the "confidence on click" affordance:
 * the reviewer sees exactly what they just committed, then it fades.
 *
 * Parent owns the visibility state — pass `toast={null}` to hide.
 */

export type ReviewToastKind = "confirm" | "flag" | "resolve" | "complete" | "error";

export interface ReviewToastSpec {
  kind: ReviewToastKind;
  label: string;
  detail?: string;
  /** Monotonic counter so back-to-back toasts of the same kind restart
   *  the fade timer. Parent should increment on every dispatch. */
  seq: number;
}

interface Props {
  toast: ReviewToastSpec | null;
  onDismiss: () => void;
}

const ICON: Record<ReviewToastKind, string> = {
  confirm: "\u2713",
  flag: "\u2691",
  resolve: "\u21BA",
  complete: "\u2605",
  error: "\u26A0",
};

export function ReviewSuccessToast({ toast, onDismiss }: Props) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDismiss, 1800);
    return () => clearTimeout(t);
    // Reset the timer on every new toast dispatch (parent bumps seq).
  }, [toast?.seq, toast, onDismiss]);

  if (!toast) return null;

  return (
    <div
      className={`review-toast review-toast-${toast.kind}`}
      role="status"
      aria-live="polite"
      data-testid="review-toast"
    >
      <span className="review-toast-icon" aria-hidden="true">
        {ICON[toast.kind]}
      </span>
      <div className="review-toast-body">
        <div className="review-toast-label">{toast.label}</div>
        {toast.detail && (
          <div className="review-toast-detail">{toast.detail}</div>
        )}
      </div>
    </div>
  );
}
