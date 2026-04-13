import { useState } from "react";
import { useAuditLog, type AuditEntry, type AuditFieldDiff } from "../lib/hooks";

interface Props {
  entityType: string;
  entityId: string;
}

const PAGE_SIZE = 25;

export function HistoryTab({ entityType, entityId }: Props) {
  const [page, setPage] = useState(0);
  const [opFilter, setOpFilter] = useState<"" | "INSERT" | "UPDATE" | "DELETE">("");

  const { data, isLoading, error } = useAuditLog({
    entityType,
    entityId,
    operation: opFilter || undefined,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  if (isLoading) return <div className="tab-placeholder">Loading history…</div>;
  if (error) return <div className="tab-placeholder">Failed to load history.</div>;
  if (!data || data.total === 0) {
    return <div className="tab-placeholder">No change history recorded yet.</div>;
  }

  const totalPages = Math.ceil(data.total / PAGE_SIZE);

  return (
    <div className="history-tab">
      <div className="history-header">
        <span className="history-count">{data.total} events</span>
        <select
          value={opFilter}
          onChange={(e) => {
            setOpFilter(e.target.value as typeof opFilter);
            setPage(0);
          }}
          className="history-filter"
        >
          <option value="">All operations</option>
          <option value="INSERT">Created</option>
          <option value="UPDATE">Updated</option>
          <option value="DELETE">Deleted</option>
        </select>
      </div>

      <ul className="history-list">
        {data.entries.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </ul>

      {totalPages > 1 && (
        <div className="history-pagination">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>
            ← Prev
          </button>
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}

function HistoryRow({ entry }: { entry: AuditEntry }) {
  const who = entry.user_display_name ?? entry.user_email ?? "unknown user";
  const when = new Date(entry.created_at).toLocaleString();
  const opLabel =
    entry.operation === "INSERT"
      ? "Created"
      : entry.operation === "UPDATE"
        ? "Updated"
        : "Deleted";

  return (
    <li className={`history-entry history-entry--${entry.operation.toLowerCase()}`}>
      <div className="history-entry-head">
        <span className="history-op">{opLabel}</span>
        <span className="history-who">{who}</span>
        <span className="history-when">{when}</span>
      </div>
      {entry.operation === "UPDATE" && entry.changes.length > 0 && (
        <ul className="history-diffs">
          {entry.changes.map((d) => (
            <DiffLine key={d.field} diff={d} />
          ))}
        </ul>
      )}
      {entry.operation === "INSERT" && entry.new_values && (
        <dl className="history-snapshot">
          {summariseSnapshot(entry.new_values).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {entry.operation === "DELETE" && entry.old_values && (
        <dl className="history-snapshot history-snapshot--deleted">
          {summariseSnapshot(entry.old_values).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

function DiffLine({ diff }: { diff: AuditFieldDiff }) {
  return (
    <li className="history-diff">
      <span className="history-diff-field">{diff.field}</span>
      <span className="history-diff-old">{formatValue(diff.old)}</span>
      <span className="history-diff-arrow">→</span>
      <span className="history-diff-new">{formatValue(diff.new)}</span>
    </li>
  );
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v === "" ? "(empty)" : truncate(v, 120);
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return truncate(JSON.stringify(v), 120);
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

const SNAPSHOT_FIELDS = [
  "title",
  "description",
  "notes",
  "workflow_steps",
  "checkpoint_question",
  "configuration_object",
];

function summariseSnapshot(values: Record<string, unknown>): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const field of SNAPSHOT_FIELDS) {
    if (field in values) {
      out.push([field, formatValue(values[field])]);
    }
  }
  return out;
}
