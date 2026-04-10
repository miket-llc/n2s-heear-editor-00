import { Activity } from "lucide-react";
import { Link } from "react-router-dom";
import { useQualityHealth } from "../lib/hooks";

export function HealNavigatorPanel() {
  const { data, isLoading } = useQualityHealth();

  return (
    <aside className="navigator heal-nav-panel">
      <div className="heal-nav-header">
        <Activity size={18} strokeWidth={1.75} />
        <span>Model Health</span>
      </div>
      <div className="heal-nav-content">
        {isLoading || !data ? (
          <div className="nav-skeleton">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton-card" />
            ))}
          </div>
        ) : (
          <>
            <div className="heal-stat-grid">
              <StatCard label="Total OCs" value={data.summary.total_ocs} />
              <StatCard label="Total BPs" value={data.summary.total_bps} />
              <StatCard
                label="OCs without BPs"
                value={data.summary.ocs_without_bps}
                severity={data.summary.ocs_without_bps > 0 ? "rose" : undefined}
              />
              <StatCard
                label="BPs without CIs"
                value={data.summary.bps_without_cis}
                severity={data.summary.bps_without_cis > 0 ? "amber" : undefined}
              />
              <StatCard
                label="BPs without DRCs"
                value={data.summary.bps_without_drcs}
                severity={data.summary.bps_without_drcs > 0 ? "amber" : undefined}
              />
              <StatCard
                label="OCs missing lineage"
                value={data.summary.ocs_null_lineage}
                severity={data.summary.ocs_null_lineage > 0 ? "amber" : undefined}
              />
            </div>
            {data.summary.total_ocs > 0 && (
              <div className="heal-completeness">
                <div className="heal-completeness-label">
                  Overall completeness
                </div>
                <div className="heal-completeness-bar">
                  <div
                    className="heal-completeness-fill"
                    style={{
                      width: `${String(Math.round(
                        data.ocs.reduce((sum, oc) => sum + oc.completeness_pct, 0) / data.ocs.length,
                      ))}%`,
                    }}
                  />
                </div>
                <div className="heal-completeness-value">
                  {Math.round(
                    data.ocs.reduce((sum, oc) => sum + oc.completeness_pct, 0) / data.ocs.length,
                  )}%
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <div className="heal-nav-footer">
        <Link to="/quality" className="heal-nav-link">
          Open Full Quality Dashboard
        </Link>
      </div>
    </aside>
  );
}

function StatCard({ label, value, severity }: { label: string; value: number; severity?: "rose" | "amber" }) {
  return (
    <div className={`heal-stat-card${severity ? ` heal-stat-${severity}` : ""}`}>
      <div className="heal-stat-value">{value}</div>
      <div className="heal-stat-label">{label}</div>
    </div>
  );
}
