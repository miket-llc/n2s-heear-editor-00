import { useState } from "react";
import {
  type HierarchyTypeAlias,
  useCreateNode,
} from "../lib/hooks";

interface Props {
  /** Short type alias the API uses (bp, ci, drc, so, ip, oc, bc, vs). */
  type: HierarchyTypeAlias;
  /** Friendly label shown on the trigger button, e.g. "Add CI". */
  label: string;
  /** Field name → value mapping that locks the new node into its parent.
   * For a CI that lives under a BP, pass `{ business_process_id: bp.id }`. */
  parentFields: Record<string, string>;
  /** Optional placeholder shown in the title input. */
  titlePlaceholder?: string;
  /** Field name used for the primary text input. Defaults to "title", but
   * screens_objects uses "screen_name". */
  titleField?: "title" | "screen_name";
}

/**
 * The minimum viable "Add a row" affordance. Renders a button that toggles
 * an inline form with one text field + Save/Cancel. On submit it calls
 * useCreateNode, which invalidates the relevant TanStack caches so the
 * tree, OC doc, and BP doc all refresh without the user navigating away.
 */
export function AddNodeRow({
  type,
  label,
  parentFields,
  titlePlaceholder,
  titleField = "title",
}: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const create = useCreateNode();

  function reset() {
    setText("");
    setOpen(false);
    create.reset();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    create.mutate(
      { type, fields: { ...parentFields, [titleField]: text.trim() } },
      { onSuccess: reset },
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        className="add-node-trigger"
        onClick={() => setOpen(true)}
      >
        + {label}
      </button>
    );
  }

  return (
    <form className="add-node-form" onSubmit={submit}>
      <input
        type="text"
        autoFocus
        className="add-node-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={titlePlaceholder ?? `New ${label.toLowerCase()} title…`}
        disabled={create.isPending}
      />
      <button
        type="submit"
        className="add-node-save"
        disabled={create.isPending || !text.trim()}
      >
        {create.isPending ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        className="add-node-cancel"
        onClick={reset}
        disabled={create.isPending}
      >
        Cancel
      </button>
      {create.isError && (
        <span className="add-node-error" role="alert">
          {create.error.message}
        </span>
      )}
    </form>
  );
}
