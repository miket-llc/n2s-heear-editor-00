import type { ScreenObject } from "../lib/hooks";

interface Props {
  items: ScreenObject[];
}

export function ScreensObjectsList({ items }: Props) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="doc-section">
      <div className="doc-section-header">
        <span className="doc-section-label">SCREENS &amp; OBJECTS</span>
        <span className="doc-section-count">{items.length}</span>
      </div>
      <div className="so-list">
        {items.map((so) => (
          <div key={so.id} className="so-item">
            <div className="so-item-name">{so.screen_name}</div>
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
    </div>
  );
}
