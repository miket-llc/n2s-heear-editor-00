import { useNavigate } from "react-router-dom";
import { Compass, ClipboardCheck, Activity, Sparkles, Settings } from "lucide-react";
import { useAppStore } from "../store/app-store";
import type { ActivityMode } from "../store/app-store";
import { useCurrentUser } from "../lib/hooks";

const MODES: { mode: ActivityMode; Icon: typeof Compass; label: string; shortLabel: string }[] = [
  { mode: "explore", Icon: Compass, label: "Explore the model", shortLabel: "Explore" },
  { mode: "review", Icon: ClipboardCheck, label: "Review queue", shortLabel: "Review" },
  { mode: "heal", Icon: Activity, label: "Model health", shortLabel: "Heal" },
  { mode: "amplify", Icon: Sparkles, label: "AI amplification", shortLabel: "Amplify" },
];

export function ActivityBar() {
  const activeMode = useAppStore((s) => s.activeMode);
  const setActiveMode = useAppStore((s) => s.setActiveMode);
  const selectedNode = useAppStore((s) => s.selectedNode);
  const { data: user } = useCurrentUser();
  const navigate = useNavigate();

  const handleClick = (mode: ActivityMode) => {
    setActiveMode(mode);
    if (mode === "review") {
      navigate("/queue");
    } else if (mode === "explore") {
      if (selectedNode?.type === "operational_capability") {
        navigate(`/oc/${selectedNode.id}`);
      }
    }
  };

  return (
    <div className="activity-bar" role="tablist" aria-orientation="vertical" aria-label="Activity modes">
      {MODES.map(({ mode, Icon, label, shortLabel }) => (
        <button
          key={mode}
          type="button"
          role="tab"
          className="activity-bar-btn"
          aria-selected={activeMode === mode}
          aria-label={label}
          onClick={() => handleClick(mode)}
        >
          <Icon size={18} strokeWidth={1.75} />
          <span className="activity-bar-label">{shortLabel}</span>
        </button>
      ))}
      <div className="activity-bar-spacer" />
      {user?.role === "admin" && (
        <button
          type="button"
          className="activity-bar-btn activity-bar-settings"
          aria-label="Settings"
          onClick={() => navigate("/settings")}
        >
          <Settings size={18} strokeWidth={1.75} />
          <span className="activity-bar-label">Settings</span>
        </button>
      )}
    </div>
  );
}
