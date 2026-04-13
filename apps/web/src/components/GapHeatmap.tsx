// Wave 5 — not wired into any route in Phase 3. Do not import.
import { Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useGapMatrix } from "../lib/hooks";
import { useAppStore } from "../store/app-store";

const GAP_LABELS: Record<string, string> = {
  no_description_oc: "No OC Desc",
  no_description_bp: "No BP Desc",
  no_cis: "No CIs",
  no_drcs: "No DRCs",
  no_diagrams: "No Diagrams",
  still_draft: "Still Draft",
};

function severityColor(count: number, max: number): string {
  if (count === 0) return "gap-cell-clear";
  const ratio = count / Math.max(max, 1);
  if (ratio > 0.5) return "gap-cell-critical";
  if (ratio > 0.25) return "gap-cell-warning";
  return "gap-cell-minor";
}

export function GapHeatmap() {
  const { data, isLoading } = useGapMatrix();
  const navigate = useNavigate();
  const setActiveMode = useAppStore((s) => s.setActiveMode);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);

  if (isLoading || !data) {
    return (
      <div className="gap-loading">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton-card" style={{ height: "40px" }} />
        ))}
      </div>
    );
  }

  // Compute max per gap type for color scaling
  const maxPerType: Record<string, number> = {};
  for (const gt of data.gap_types) {
    maxPerType[gt] = Math.max(1, ...data.cells.filter((c) => c.gap_type === gt).map((c) => c.count));
  }

  const handleCellClick = (cell: { vs_id: string; entity_ids: string[] }) => {
    const firstId = cell.entity_ids[0];
    if (firstId) {
      setActiveMode("explore");
      setSelectedNode({ type: "operational_capability", id: firstId });
      navigate(`/oc/${firstId}`);
    }
  };

  const handleAiClick = (e: React.MouseEvent, vsTitle: string, gapType: string) => {
    e.stopPropagation();
    setActiveMode("amplify");
    // In a future wave, this pre-scopes the AI campaign
    void vsTitle;
    void gapType;
  };

  return (
    <div className="gap-heatmap">
      <div className="gap-heatmap-scroll">
        <table className="gap-heatmap-table">
          <thead>
            <tr>
              <th className="gap-heatmap-corner" />
              {data.gap_types.map((gt) => (
                <th key={gt} className="gap-heatmap-col-header">
                  {GAP_LABELS[gt] ?? gt}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.value_streams.map((vs) => (
              <tr key={vs.id}>
                <td className="gap-heatmap-row-label">{vs.title}</td>
                {data.gap_types.map((gt) => {
                  const cell = data.cells.find(
                    (c) => c.vs_id === vs.id && c.gap_type === gt,
                  );
                  const count = cell?.count ?? 0;
                  const max = maxPerType[gt] ?? 1;
                  const colorClass = severityColor(count, max);

                  return (
                    <td key={gt} className={`gap-heatmap-cell ${colorClass}`}>
                      {count > 0 && cell ? (
                        <button
                          type="button"
                          className="gap-heatmap-open"
                          onClick={() => handleCellClick(cell)}
                          title={`${String(count)} entities — click to explore`}
                          aria-label={`Open ${String(count)} ${GAP_LABELS[gt] ?? gt} gaps for ${vs.title}`}
                        >
                          <span className="gap-cell-count">{count}</span>
                        </button>
                      ) : (
                        <span className="gap-cell-count" aria-hidden="true" />
                      )}
                      {count > 0 && (
                        <button
                          type="button"
                          className="gap-cell-ai"
                          onClick={(e) => handleAiClick(e, vs.title, gt)}
                          title="Fix with AI"
                        >
                          <Sparkles size={10} />
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="gap-legend">
        <span className="gap-legend-item"><span className="gap-legend-swatch gap-cell-clear" /> No gaps</span>
        <span className="gap-legend-item"><span className="gap-legend-swatch gap-cell-minor" /> Minor</span>
        <span className="gap-legend-item"><span className="gap-legend-swatch gap-cell-warning" /> Warning</span>
        <span className="gap-legend-item"><span className="gap-legend-swatch gap-cell-critical" /> Critical</span>
      </div>
    </div>
  );
}
