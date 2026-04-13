import type { ScreenObject } from "../lib/hooks";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";

interface Props {
  items: ScreenObject[];
  /** When provided, renders inline "+ Add Screen/Object" + per-row Delete. */
  bpId?: string;
}

export function ScreensObjectsList({ items, bpId }: Props) {
  if (items.length === 0 && !bpId) return null;

  return (
    <div className="doc-section">
      <div className="doc-section-header">
        <span className="doc-section-label">SCREENS &amp; OBJECTS</span>
        <span className="doc-section-count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        !bpId && (
          <div className="tab-placeholder tab-placeholder--compact">No screens or objects.</div>
        )
      ) : (
        <div className="so-list">
          {items.map((so) => (
            <div key={so.id} className="so-item">
              <div className="so-item-header">
                <div className="so-item-name">{so.screen_name}</div>
                {bpId && (
                  <span className="so-item-actions">
                    <DeleteNodeButton type="so" id={so.id} label={so.screen_name} />
                  </span>
                )}
              </div>
              {so.primary_user_actions && so.primary_user_actions.length > 0 && (
                <div className="so-item-detail">
                  <span className="so-detail-label">Actions:</span>
                  {so.primary_user_actions.join(", ")}
                </div>
              )}
              {so.key_objects_displayed && so.key_objects_displayed.length > 0 && (
                <div className="so-item-detail">
                  <span className="so-detail-label">Objects:</span>
                  {so.key_objects_displayed.join(", ")}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {bpId && (
        <AddNodeRow
          type="so"
          label="Add Screen/Object"
          parentFields={{ business_process_id: bpId }}
          titlePlaceholder="New screen or object name…"
          titleField="screen_name"
        />
      )}
    </div>
  );
}
