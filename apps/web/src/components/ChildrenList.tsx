import { useAppStore } from "../store/app-store";
import type { SelectedNode } from "../store/app-store";

interface ChildRow {
  id: string;
  external_id: string | null;
  title: string;
  count?: number;
  countLabel?: string;
  completeness_pct?: number;
  flag_count?: number;
  targetType: SelectedNode["type"];
}

interface Props {
  label: string;
  count: number;
  children: ChildRow[];
}

function completenessColor(pct: number): string {
  if (pct === 0) return "var(--text-muted)";
  if (pct < 25) return "#f97316";
  if (pct < 75) return "#f59e0b";
  if (pct < 100) return "var(--accent)";
  return "var(--emerald)";
}

export function ChildrenList({ label, count, children }: Props) {
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const setNavigatorMode = useAppStore((s) => s.setNavigatorMode);

  const handleClick = (child: ChildRow) => {
    setSelectedNode({ type: child.targetType, id: child.id });
    setNavigatorMode("hierarchy");
  };

  return (
    <div className="doc-section">
      <div className="doc-section-header">
        <span className="doc-section-label">{label}</span>
        <span className="doc-section-count">{count}</span>
      </div>
      <div className="children-list">
        {children.map((child) => (
          <button
            key={child.id}
            type="button"
            className="children-list-row"
            onClick={() => handleClick(child)}
          >
            <span className="children-list-title">{child.title}</span>
            <span className="children-list-meta">
              {child.count !== undefined && child.countLabel && (
                <span className="children-list-stat">
                  {child.count} {child.countLabel}
                </span>
              )}
              {child.completeness_pct !== undefined && (
                <span
                  className="children-list-pct"
                  style={{ color: completenessColor(child.completeness_pct) }}
                >
                  {child.completeness_pct}%
                </span>
              )}
              {child.flag_count !== undefined && child.flag_count > 0 && (
                <span className="flag-badge">{child.flag_count}</span>
              )}
              <span className="children-list-chevron">&rsaquo;</span>
            </span>
          </button>
        ))}
        {children.length === 0 && (
          <div className="tab-placeholder tab-placeholder--compact">None.</div>
        )}
      </div>
    </div>
  );
}
