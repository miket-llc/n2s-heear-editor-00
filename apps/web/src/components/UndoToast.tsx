import { useEffect, useRef, useState } from "react";

/**
 * R-04 — Single-slot undo toast for the admin assignments page.
 *
 * Owned by `AssignmentsPage` and rendered fixed-position at the bottom of
 * the viewport. Handles its own 10-second countdown and dismissal — the
 * page-level state just sets a `UndoToastSpec` (or `null` to clear) and
 * passes it as the `spec` prop. The toast clears itself on:
 *
 *   1. Timer expiry (calls `onExpire` so the page can drop the spec)
 *   2. User clicks **Undo** (calls `spec.onUndo`, then `onExpire`)
 *   3. User clicks the close button
 *
 * Why a singleton, not a queue: bulk-misrouting cleanup with five toasts
 * stacked would be miserable. Each new delete cancels the previous undo
 * window — admin loses the ability to undo the older deletion, which is
 * the right tradeoff (hands-on routing is the loop, not bulk auditing).
 *
 * Why scoped to the page rather than a global store: only one consumer
 * exists today. Lifting it to a context/provider before there are two
 * call sites would be over-engineering. If Wave 4 needs a global toast,
 * generalize then.
 */
export interface UndoToastSpec {
  /** Stable id, used as a React key so consecutive deletes restart the countdown. */
  id: string;
  message: string;
  /** True for in_progress / complete deletes — surfaces the stakes in the toast copy. */
  hadProgress: boolean;
  onUndo: () => void;
}

interface Props {
  spec: UndoToastSpec | null;
  /** Called when the toast clears for any reason (timer, undo, dismiss). */
  onExpire: () => void;
}

const TIMEOUT_MS = 10_000;

export function UndoToast({ spec, onExpire }: Props) {
  const [secondsLeft, setSecondsLeft] = useState(10);
  // Ref-trick: keep the latest `onExpire` reachable from inside the
  // timer without listing it in the effect deps. The parent typically
  // passes a fresh arrow function on every render, so listing it would
  // restart the countdown on every parent re-render.
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!spec) return;
    setSecondsLeft(10);
    const start = Date.now();
    const tick = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((TIMEOUT_MS - (Date.now() - start)) / 1000),
      );
      setSecondsLeft(remaining);
    }, 250);
    const expireTimer = window.setTimeout(() => {
      onExpireRef.current();
    }, TIMEOUT_MS);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(expireTimer);
    };
    // `spec?.id` keys the effect: a new spec restarts the countdown
    // even if the rest of the spec object is referentially identical.
  }, [spec?.id]);

  if (!spec) return null;

  return (
    <div
      className="undo-toast"
      role="status"
      aria-live="polite"
      data-testid="undo-toast"
    >
      <div className="undo-toast-icon" aria-hidden="true">
        {spec.hadProgress ? "⚠" : "✓"}
      </div>
      <div className="undo-toast-message">
        <div className="undo-toast-text">{spec.message}</div>
        <div className="undo-toast-subtext">
          Undo available for {secondsLeft}s
        </div>
      </div>
      <button
        type="button"
        className="undo-toast-undo"
        data-testid="undo-toast-undo"
        onClick={() => {
          spec.onUndo();
          onExpire();
        }}
      >
        Undo
      </button>
      <button
        type="button"
        className="undo-toast-close"
        aria-label="Dismiss"
        onClick={onExpire}
      >
        ×
      </button>
    </div>
  );
}
