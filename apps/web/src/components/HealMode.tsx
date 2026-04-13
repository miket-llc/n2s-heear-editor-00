import { useHealthPulse } from "../lib/hooks";
import { HealthPulse } from "./HealthPulse";
import { OrphanWorkspace } from "./OrphanWorkspace";

interface Props {
  scope?: { type: "all" | "vs" | "bc"; id?: string; title?: string };
}

export function HealMode({ scope: _scope }: Props) {
  const { data: pulse, isLoading } = useHealthPulse();

  return (
    <div className="heal-mode">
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

      <div className="heal-tab-content">
        <OrphanWorkspace />
      </div>
    </div>
  );
}

export { HealSidebar } from "./HealSidebar";
