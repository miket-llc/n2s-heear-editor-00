import { useState } from "react";
import { useStoriesByOc, useStoriesByBp } from "../lib/hooks";

interface Props {
  entityType: "operational_capability" | "business_process";
  entityId: string;
}

const PAGE_SIZE = 25;

export function UserStoriesTab({ entityType, entityId }: Props) {
  const [page, setPage] = useState(0);
  const [moduleFilter, setModuleFilter] = useState("");
  const [triageFilter, setTriageFilter] = useState("");

  const isOc = entityType === "operational_capability";

  const ocResult = useStoriesByOc(
    isOc ? entityId : null,
    {
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
      module: moduleFilter || undefined,
      triage_action: triageFilter || undefined,
    },
  );

  const bpResult = useStoriesByBp(
    !isOc ? entityId : null,
    { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
  );

  const result = isOc ? ocResult : bpResult;
  const { data, isLoading } = result;

  if (isLoading) {
    return <div className="tab-placeholder">Loading user stories...</div>;
  }

  if (!data || data.total === 0) {
    return <div className="tab-placeholder">No user stories linked to this {isOc ? "operational capability" : "business process"}.</div>;
  }

  const totalPages = Math.ceil(data.total / PAGE_SIZE);

  return (
    <div className="stories-tab">
      <div className="stories-header">
        <span className="stories-count">{data.total} stories</span>
        {isOc && (
          <div className="stories-filters">
            <input
              type="text"
              className="stories-filter-input"
              placeholder="Filter by module..."
              aria-label="Filter stories by module"
              value={moduleFilter}
              onChange={(e) => { setModuleFilter(e.target.value); setPage(0); }}
            />
            <input
              type="text"
              className="stories-filter-input"
              placeholder="Filter by triage..."
              aria-label="Filter stories by triage action"
              value={triageFilter}
              onChange={(e) => { setTriageFilter(e.target.value); setPage(0); }}
            />
          </div>
        )}
      </div>
      <table className="stories-table">
        <thead>
          <tr>
            <th>Story ID</th>
            <th>Title</th>
            <th>Module</th>
            <th>Persona</th>
            <th>Application</th>
            <th>Triage</th>
          </tr>
        </thead>
        <tbody>
          {data.stories.map((story) => (
            <tr key={story.id}>
              <td className="stories-id">{story.story_id}</td>
              <td>{story.title}</td>
              <td>{story.module ?? "—"}</td>
              <td>{story.persona ?? "—"}</td>
              <td>{story.application ?? "—"}</td>
              <td>
                {story.triage_action ? (
                  <span className="stories-triage-badge">{story.triage_action}</span>
                ) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="stories-pagination">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </button>
          <span>Page {page + 1} of {totalPages}</span>
          <button
            type="button"
            disabled={page >= totalPages - 1}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
