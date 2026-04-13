// Wave 5 — not wired into any route in Phase 3. Do not import.
import { FileDown, Clock } from "lucide-react";
import { useImportLog } from "../lib/hooks";

export function ImportLogView() {
  const { data, isLoading } = useImportLog();

  if (isLoading || !data) {
    return (
      <div className="import-log-loading">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton-card" style={{ height: "60px" }} />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="import-log-empty">
        <FileDown size={32} strokeWidth={1.25} />
        <div>No import history yet.</div>
      </div>
    );
  }

  return (
    <div className="import-log-timeline">
      {data.map((entry) => {
        const details = entry.details;
        const inserted = (details?.inserted as number | undefined) ?? 0;
        const updated = (details?.updated as number | undefined) ?? 0;
        const skipped = (details?.skipped as number | undefined) ?? 0;

        return (
          <div key={entry.id} className="import-log-entry">
            <div className="import-log-dot" />
            <div className="import-log-card">
              <div className="import-log-header">
                <FileDown size={14} />
                <span className="import-log-file">{entry.source_file ?? "Unknown file"}</span>
                <span className="import-log-time">
                  <Clock size={11} />
                  {new Date(entry.timestamp).toLocaleDateString()} {new Date(entry.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              {entry.user_name && (
                <div className="import-log-user">by {entry.user_name}</div>
              )}
              <div className="import-log-stats">
                {inserted > 0 && <span className="import-log-stat import-log-new">+{inserted} new</span>}
                {updated > 0 && <span className="import-log-stat import-log-changed">{updated} updated</span>}
                {skipped > 0 && <span className="import-log-stat import-log-skip">{skipped} skipped</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
