import { useHealthPulse } from "../lib/hooks";
import { HealthPulse } from "./HealthPulse";
import { OrphanWorkspace } from "./OrphanWorkspace";
import { GapHeatmap } from "./GapHeatmap";
import { ImportLogView } from "./ImportLogView";

interface Props {
  activeTab?: string;
  scope?: { type: "all" | "vs" | "bc"; id?: string; title?: string };
}

export function HealMode({ activeTab = "orphans", scope: _scope }: Props) {
  const { data: pulse, isLoading } = useHealthPulse();

  return (
    <div className="heal-mode">
      {/* Health Pulse — always visible, never scrolls */}
      <div className="heal-pulse-sticky">
        {isLoading || !pulse ? (
          <div className="heal-pulse-skeleton">
            <div className="skeleton-card" style={{ width: "120px", height: "120px", borderRadius: "50%" }} />
            <div className="pulse-skeleton-counts">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="skeleton-card" style={{ width: "80px", height: "48px" }} />
              ))}
            </div>
          </div>
        ) : (
          <HealthPulse pulse={pulse} />
        )}
      </div>

      {/* Tab content */}
      <div
        className="heal-tab-content"
        id={`heal-sidebar-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`heal-sidebar-tab-${activeTab}`}
      >
        {activeTab === "orphans" && <OrphanWorkspace />}
        {activeTab === "gaps" && <GapHeatmap />}
        {activeTab === "imports" && <ImportLogView />}
      </div>
    </div>
  );
}

/** Sidebar component selector for HealMode */
export { HealSidebar } from "./HealSidebar";
