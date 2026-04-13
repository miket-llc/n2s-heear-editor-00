import { useState } from "react";
import {
  type HierarchyTypeAlias,
  useDeleteNode,
} from "../lib/hooks";
import { ApiError } from "../lib/api";

interface Props {
  type: HierarchyTypeAlias;
  id: string;
  label: string;
  /** Optional callback fired after a successful delete. */
  onDeleted?: () => void;
}

/**
 * Confirm-then-delete affordance with cascade-aware retry. First click on
 * Delete sends a normal DELETE; if the server responds 409 with child
 * counts, the UI flips to a "Delete with N children" force option per the
 * W4-01 cascade contract.
 */
export function DeleteNodeButton({ type, id, label, onDeleted }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [childCounts, setChildCounts] = useState<Record<string, number> | null>(
    null,
  );
  const del = useDeleteNode();

  function reset() {
    setConfirming(false);
    setChildCounts(null);
    del.reset();
  }

  async function tryDelete(force: boolean) {
    try {
      await del.mutateAsync({ type, id, force });
      reset();
      onDeleted?.();
    } catch (e) {
      // 409 carries child_counts in the body; surface it as a force prompt.
      if (e instanceof ApiError && e.status === 409) {
        const body = e.body as { child_counts?: Record<string, number> } | null;
        if (body?.child_counts) {
          setChildCounts(body.child_counts);
          return;
        }
      }
      throw e;
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        className="delete-node-trigger"
        onClick={() => setConfirming(true)}
        aria-label={`Delete ${label}`}
      >
        Delete
      </button>
    );
  }

  if (childCounts) {
    const total = Object.values(childCounts).reduce((a, b) => a + b, 0);
    return (
      <span className="delete-node-confirm">
        Has {total} child{total === 1 ? "" : "ren"}.{" "}
        <button
          type="button"
          className="delete-node-force"
          onClick={() => void tryDelete(true)}
          disabled={del.isPending}
        >
          {del.isPending ? "Deleting…" : "Delete with children"}
        </button>{" "}
        <button type="button" className="delete-node-cancel" onClick={reset}>
          Cancel
        </button>
      </span>
    );
  }

  return (
    <span className="delete-node-confirm">
      Delete {label}?{" "}
      <button
        type="button"
        className="delete-node-confirm-yes"
        onClick={() => void tryDelete(false)}
        disabled={del.isPending}
      >
        {del.isPending ? "Deleting…" : "Yes, delete"}
      </button>{" "}
      <button type="button" className="delete-node-cancel" onClick={reset}>
        Cancel
      </button>
    </span>
  );
}
