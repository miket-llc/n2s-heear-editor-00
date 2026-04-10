import { Activity } from "lucide-react";
import { Link } from "react-router-dom";
import { useQualityHealth } from "../lib/hooks";

export function HealDocPlaceholder() {
  const { data } = useQualityHealth();

  return (
    <div className="editor-empty heal-doc-placeholder">
      <div className="heal-doc-icon">
        <Activity size={48} strokeWidth={1.25} />
      </div>
      <div className="editor-empty-title">Model Health Center</div>
      <div className="editor-empty-hint">
        Diagnostic tools, gap analysis, and healing workflows are coming in Wave 2.
      </div>
      {data && (
        <div className="heal-doc-summary">
          {data.summary.total_ocs} OCs &middot; {data.summary.total_bps} BPs &middot;{" "}
          {Math.round(
            data.ocs.length > 0
              ? data.ocs.reduce((sum, oc) => sum + oc.completeness_pct, 0) / data.ocs.length
              : 0,
          )}% reviewed
        </div>
      )}
      <Link to="/quality" className="heal-doc-cta">
        View Quality Dashboard
      </Link>
    </div>
  );
}
