import { useEffect } from "react";

/**
 * R-05 — Help overlay for the Review Workspace keyboard shortcuts.
 * Toggled by `?` from the workspace keyboard handler; closed by `Esc`
 * (handled in-component so the close key is consistent with every
 * other modal). Not a command palette — this is a reference strip.
 */

interface Props {
  open: boolean;
  onClose: () => void;
}

interface Shortcut {
  keys: string[];
  label: string;
}

const BINDINGS: { group: string; items: Shortcut[] }[] = [
  {
    group: "Field actions",
    items: [
      { keys: ["c"], label: "Confirm current field" },
      { keys: ["f"], label: "Flag current field (opens note input)" },
      { keys: ["u"], label: "Unmark (confirmed \u2192 unreviewed)" },
      { keys: ["r"], label: "Resolve flag (flagged \u2192 unreviewed)" },
    ],
  },
  {
    group: "Navigation",
    items: [
      { keys: ["j", "\u2193"], label: "Next unreviewed field" },
      { keys: ["k", "\u2191"], label: "Previous unreviewed field" },
      { keys: ["shift", "j"], label: "Next field (includes confirmed)" },
      { keys: ["shift", "k"], label: "Previous field (includes confirmed)" },
    ],
  },
  {
    group: "Queue",
    items: [
      { keys: ["n"], label: "Next OC in queue" },
      { keys: ["p"], label: "Previous OC in queue" },
      { keys: ["d"], label: "Mark assignment done (100% + zero flagged)" },
    ],
  },
  {
    group: "Other",
    items: [
      { keys: ["?"], label: "Show / hide this help" },
      { keys: ["esc"], label: "Close flag input / help / blur focus" },
    ],
  },
];

export function ReviewHelpOverlay({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="review-help-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-help-title"
      onClick={onClose}
      data-testid="review-help-overlay"
    >
      <div
        className="review-help-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="review-help-header">
          <h2 id="review-help-title" className="review-help-title">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            className="review-help-close"
            onClick={onClose}
            aria-label="Close help overlay"
          >
            &times;
          </button>
        </div>
        <div className="review-help-grid">
          {BINDINGS.map((group) => (
            <div key={group.group} className="review-help-group">
              <div className="review-help-group-label">{group.group}</div>
              <ul className="review-help-list">
                {group.items.map((b) => (
                  <li key={b.label} className="review-help-row">
                    <span className="review-help-keys">
                      {b.keys.map((k, i) => (
                        <span key={`${k}-${String(i)}`} className="review-help-key">
                          {k}
                        </span>
                      ))}
                    </span>
                    <span className="review-help-label">{b.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="review-help-footnote">
          Shortcuts pause while a text input is focused.
        </div>
      </div>
    </div>
  );
}
