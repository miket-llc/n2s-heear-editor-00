import { useNavigate } from "react-router-dom";
import { useReviewQueue, useCurrentUser } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
import type { OCSummary } from "../lib/hooks";

interface Props {
  filter: string;
  activeOcId: string | null;
}

function filterItems(items: OCSummary[], filter: string): OCSummary[] {
  if (!filter) return items;
  const lower = filter.toLowerCase();
  return items.filter((i) => i.title.toLowerCase().includes(lower));
}

function progressClass(pct: number): string {
  if (pct >= 80) return "fill-high";
  if (pct >= 30) return "fill-mid";
  return "fill-low";
}

export function QueueNavigator({ filter, activeOcId }: Props) {
  const { data: user } = useCurrentUser();
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);
  const navigate = useNavigate();
  const { data: queue, isLoading } = useReviewQueue(user?.id ?? null);

  if (isLoading || !queue) {
    return (
      <div className="nav-skeleton">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton-card" />
        ))}
      </div>
    );
  }

  // Find most recently touched in_progress for Continue button
  const inProgressSorted = [...queue.in_progress].sort((a, b) => {
    if (!a.last_touched) return 1;
    if (!b.last_touched) return -1;
    return new Date(b.last_touched).getTime() - new Date(a.last_touched).getTime();
  });
  const continueOc = inProgressSorted[0] ?? null;

  const sections: { key: string; label: string; items: OCSummary[]; colorClass: string }[] = [
    { key: "flagged", label: "Flagged", items: filterItems(queue.flagged, filter), colorClass: "rose" },
    { key: "in_progress", label: "In Progress", items: filterItems(queue.in_progress, filter), colorClass: "amber" },
    { key: "not_started", label: "Not Started", items: filterItems(queue.not_started, filter), colorClass: "ghost" },
    { key: "complete", label: "Complete", items: filterItems(queue.complete, filter), colorClass: "emerald" },
  ];

  return (
    <>
      {continueOc && (
        <button
          type="button"
          className="queue-resume"
          onClick={() => { setSelectedNode({ type: "operational_capability", id: continueOc.id }); navigate(`/oc/${continueOc.id}`); }}
          aria-label={`Continue reviewing: ${continueOc.title}`}
        >
          Continue: {continueOc.title}
        </button>
      )}

      {sections.map((section) => (
        <div key={section.key} role="region" aria-label={`${section.label} queue`}>
          <div className="queue-section-label" id={`queue-section-${section.key}`}>
            {section.label}{" "}
            <span className={`queue-section-count count-${section.colorClass}`}>
              {section.items.length}
            </span>
          </div>

          {section.items.length === 0 && (
            <div className="queue-empty">No OCs in this category</div>
          )}

          <ul role="list" aria-labelledby={`queue-section-${section.key}`} style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {section.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`queue-item${item.flag_count > 0 ? " has-flags" : ""}${item.id === activeOcId ? " active" : ""}${section.key === "complete" ? " completed" : ""}`}
                  onClick={() => { setSelectedNode({ type: "operational_capability", id: item.id }); navigate(`/oc/${item.id}`); }}
                  aria-current={item.id === activeOcId ? "true" : undefined}
                  aria-label={`${item.title}, ${String(item.progress_pct)}% complete${item.flag_count > 0 ? `, ${String(item.flag_count)} flags` : ""}`}
                >
                  <div className="queue-item-title">{item.title}</div>
                  <div className="queue-item-context">
                    {item.breadcrumb.vs} &rsaquo; {item.breadcrumb.bc}
                  </div>
                  <div className="queue-item-meta">
                    <div className="queue-progress" role="progressbar" aria-valuenow={item.progress_pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${String(item.progress_pct)}% reviewed`}>
                      <div
                        className={`queue-progress-fill ${progressClass(item.progress_pct)}`}
                        style={{ width: `${String(item.progress_pct)}%` }}
                      />
                    </div>
                    <span className="queue-pct" aria-hidden="true">{item.progress_pct}%</span>
                    {item.flag_count > 0 && (
                      <span className="queue-flags">
                        <span className="queue-flag-dot" aria-hidden="true" />
                        {item.flag_count} {item.flag_count === 1 ? "flag" : "flags"}
                      </span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
