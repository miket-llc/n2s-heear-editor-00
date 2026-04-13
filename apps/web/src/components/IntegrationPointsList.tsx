import type { IntegrationPoint } from "../lib/hooks";
import { AddNodeRow } from "./AddNodeRow";
import { DeleteNodeButton } from "./DeleteNodeButton";

interface Props {
  items: IntegrationPoint[];
  /** When provided, renders inline "+ Add Integration Point" + per-row Delete. */
  bpId?: string;
}

export function IntegrationPointsList({ items, bpId }: Props) {
  if (items.length === 0 && !bpId) return null;

  return (
    <div className="doc-section">
      <div className="doc-section-header">
        <span className="doc-section-label">INTEGRATION POINTS</span>
        <span className="doc-section-count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        !bpId && (
          <div className="tab-placeholder tab-placeholder--compact">No integration points.</div>
        )
      ) : (
        <div className="ip-list">
          {items.map((ip) => (
            <div key={ip.id} className="ip-item">
              <div className="ip-item-header">
                <span className="ip-item-name">{ip.title}</span>
                {ip.direction && (
                  <span className={`ip-direction ip-direction--${ip.direction}`}>
                    {ip.direction}
                  </span>
                )}
                {bpId && (
                  <span className="ip-item-actions">
                    <DeleteNodeButton type="ip" id={ip.id} label={ip.title} />
                  </span>
                )}
              </div>
              {(ip.source_system || ip.target_system) && (
                <div className="ip-item-detail">
                  <span className="ip-detail-label">Systems:</span>
                  {ip.source_system ?? "?"} → {ip.target_system ?? "?"}
                </div>
              )}
              {ip.method && (
                <div className="ip-item-detail">
                  <span className="ip-detail-label">Method:</span>
                  {ip.method}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {bpId && (
        <AddNodeRow
          type="ip"
          label="Add Integration Point"
          parentFields={{ business_process_id: bpId }}
          titlePlaceholder="New integration point title…"
        />
      )}
    </div>
  );
}
