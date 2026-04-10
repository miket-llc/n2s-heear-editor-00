import { Sparkles } from "lucide-react";
import { useQualityHealth } from "../lib/hooks";

export function AmplifyNavigatorPanel() {
  const { data } = useQualityHealth();

  const underpopulatedBps = data
    ? data.ocs.reduce((sum, oc) => sum + (oc.avg_ci_per_bp < 5 ? oc.bp_count : 0), 0)
    : null;

  return (
    <aside className="navigator amplify-nav-panel">
      <div className="amplify-nav-header">
        <Sparkles size={18} strokeWidth={1.75} />
        <span>AI Amplification</span>
      </div>
      <div className="amplify-nav-content">
        <p className="amplify-nav-description">
          Bulk AI generation, intelligent gap-filling, and content suggestions will scale
          human expertise across the entire model.
        </p>
        {underpopulatedBps !== null && underpopulatedBps > 0 && (
          <div className="amplify-nav-stat">
            <span className="amplify-nav-stat-value">{underpopulatedBps}</span>
            <span className="amplify-nav-stat-label">
              BPs could benefit from AI-generated CIs and DRCs
            </span>
          </div>
        )}
        <div className="amplify-nav-note">
          Per-BP AI generation is available now via the Explore and Author modes.
        </div>
      </div>
    </aside>
  );
}
