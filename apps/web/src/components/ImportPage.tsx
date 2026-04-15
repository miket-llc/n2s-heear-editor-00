import { useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../lib/api";

interface FieldDiff {
  field: string;
  before: string | null;
  after: string | null;
}

interface DiffEntry {
  status: "new" | "changed" | "unchanged" | "removed";
  external_id: string;
  title: string;
  entity_type: string;
  field_diffs?: FieldDiff[];
  db_id?: string;
}

interface ImportDiff {
  import_id: string;
  filename: string;
  parsed_at: string;
  summary: { new: number; changed: number; unchanged: number; removed: number };
  entities: Record<string, DiffEntry[]>;
}

type PageState = "upload" | "review" | "result";
type ImportMode = "workbook" | "crosswalk";

interface CrosswalkPreview {
  external_id: string;
  title: string;
  oc_id: string;
  heear_v2_name: string | null;
  product_team_name: string | null;
  educause_name: string | null;
}

interface CrosswalkResult {
  import_id: string;
  matched: number;
  unmatched: string[];
  preview: CrosswalkPreview[];
}

export function ImportPage() {
  const [importMode, setImportMode] = useState<ImportMode>("workbook");
  const [state, setState] = useState<PageState>("upload");
  const [diff, setDiff] = useState<ImportDiff | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleteIds, setDeleteIds] = useState<Set<string>>(new Set());
  const [commitResult, setCommitResult] = useState<Record<string, number> | null>(null);
  const [activeSection, setActiveSection] = useState<string>("new");

  const handleFileUpload = useCallback(async (file: File) => {
    setLoading(true);
    setErrors([]);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/import/parse", {
        method: "POST",
        body: formData,
      });
      const data = await res.json() as { valid: boolean; errors: string[]; diff: ImportDiff | null };

      if (!data.valid || !data.diff) {
        setErrors(data.errors);
        setLoading(false);
        return;
      }

      setDiff(data.diff);
      setState("review");
    } catch (e) {
      setErrors([(e as Error).message]);
    }
    setLoading(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith(".xlsx")) {
      void handleFileUpload(file);
    }
  }, [handleFileUpload]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFileUpload(file);
  }, [handleFileUpload]);

  const toggleDelete = (id: string) => {
    setDeleteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCommit = async () => {
    if (!diff) return;
    setLoading(true);
    try {
      const result = await apiFetch<{ counts: Record<string, number> }>("/import/commit", {
        method: "POST",
        body: JSON.stringify({
          import_id: diff.import_id,
          delete_ids: Array.from(deleteIds),
        }),
      });
      setCommitResult(result.counts);
      setState("result");
    } catch (e) {
      setErrors([(e as Error).message]);
    }
    setLoading(false);
  };

  const handleCancel = () => {
    setDiff(null);
    setErrors([]);
    setDeleteIds(new Set());
    setState("upload");
  };

  // --- Crosswalk state ---
  const [cwResult, setCwResult] = useState<CrosswalkResult | null>(null);
  const [cwCommitResult, setCwCommitResult] = useState<{ updated: number } | null>(null);
  const [cwState, setCwState] = useState<PageState>("upload");
  const [cwLoading, setCwLoading] = useState(false);
  const [cwErrors, setCwErrors] = useState<string[]>([]);

  const handleCwFileUpload = useCallback(async (file: File) => {
    setCwLoading(true);
    setCwErrors([]);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/import/crosswalk", { method: "POST", body: formData });
      const data = await res.json() as CrosswalkResult & { error?: string };
      if (!res.ok) {
        setCwErrors([data.error ?? "Parse failed"]);
        setCwLoading(false);
        return;
      }
      setCwResult(data);
      setCwState("review");
    } catch (e) {
      setCwErrors([(e as Error).message]);
    }
    setCwLoading(false);
  }, []);

  const handleCwCommit = async () => {
    if (!cwResult) return;
    setCwLoading(true);
    try {
      const result = await apiFetch<{ updated: number }>("/import/crosswalk/commit", {
        method: "POST",
        body: JSON.stringify({ import_id: cwResult.import_id }),
      });
      setCwCommitResult(result);
      setCwState("result");
    } catch (e) {
      setCwErrors([(e as Error).message]);
    }
    setCwLoading(false);
  };

  // Collect all entries by status
  const entriesByStatus = diff ? groupByStatus(diff) : null;

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="topbar-logo">
          Consulting Toolkit <span className="topbar-logo-dim">Editor</span>
        </div>
        <div className="breadcrumb">
          <Link to="/queue" className="breadcrumb-item breadcrumb-btn">Queue</Link>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <span className="breadcrumb-current">Import</span>
        </div>
        <div className="topbar-spacer" />
      </div>

      <main className="editor-panel" style={{ flex: 1 }}>
        <div className="import-page">
          {/* Mode tabs */}
          <div className="import-mode-tabs">
            <button
              type="button"
              className={`import-mode-tab${importMode === "workbook" ? " active" : ""}`}
              onClick={() => setImportMode("workbook")}
            >
              Workbook
            </button>
            <button
              type="button"
              className={`import-mode-tab${importMode === "crosswalk" ? " active" : ""}`}
              onClick={() => setImportMode("crosswalk")}
            >
              Crosswalk
            </button>
          </div>

          {importMode === "workbook" && (
          <div>
          <h1 className="import-title">Import Workbook</h1>

          {/* Upload State */}
          {state === "upload" && (
            <div>
              <div
                className="import-dropzone"
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
              >
                {loading ? (
                  <div className="import-loading">Parsing workbook...</div>
                ) : (
                  <>
                    <div className="dropzone-icon">&#x1F4C4;</div>
                    <div className="dropzone-text">
                      Drop an .xlsx file here or{" "}
                      <label className="dropzone-browse">
                        browse
                        <input
                          type="file"
                          accept=".xlsx"
                          aria-label="Choose workbook file"
                          onChange={handleFileInput}
                          hidden
                        />
                      </label>
                    </div>
                  </>
                )}
              </div>

              {errors.length > 0 && (
                <div className="import-errors">
                  <div className="import-errors-title">Validation Errors ({errors.length})</div>
                  <ul className="import-errors-list">
                    {errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Review State */}
          {state === "review" && diff && entriesByStatus && (
            <div>
              <div className="import-summary">
                <div className="summary-item summary-new">
                  <span className="summary-count">{diff.summary.new}</span> New
                </div>
                <div className="summary-item summary-changed">
                  <span className="summary-count">{diff.summary.changed}</span> Changed
                </div>
                <div className="summary-item summary-removed">
                  <span className="summary-count">{diff.summary.removed}</span> Removed
                </div>
                <div className="summary-item summary-unchanged">
                  <span className="summary-count">{diff.summary.unchanged}</span> Unchanged
                </div>
              </div>

              <div className="import-filename">File: {diff.filename}</div>

              {/* Section tabs */}
              <div className="editor-tabs" style={{ marginBottom: 16 }}>
                {(["new", "changed", "removed", "unchanged"] as const).map((status) => {
                  const count = entriesByStatus[status].length;
                  return (
                    <button
                      type="button"
                      key={status}
                      className={`tab${activeSection === status ? " active" : ""}`}
                      onClick={() => setActiveSection(status)}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                      <span className="tab-count">{count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Entry list */}
              <div className="import-entries">
                {entriesByStatus[activeSection as keyof typeof entriesByStatus]?.map((entry) => (
                  (() => {
                    const deleteId = entry.status === "removed" ? entry.db_id : undefined;
                    return (
                      <div key={`${entry.entity_type}-${entry.external_id}`} className={`import-entry entry-${entry.status}`}>
                        <div className="entry-header">
                          <span className="entry-type-badge">{entry.entity_type.replace(/_/g, " ")}</span>
                          <span className="entry-title">{entry.title}</span>
                          <span className="entry-id">{entry.external_id}</span>
                          {deleteId ? (
                            <label className="entry-delete-toggle">
                              <input
                                type="checkbox"
                                checked={deleteIds.has(deleteId)}
                                aria-label={`Mark ${entry.title} for deletion`}
                                onChange={() => toggleDelete(deleteId)}
                              />
                              Mark for deletion
                            </label>
                          ) : null}
                        </div>
                        {entry.status === "changed" && entry.field_diffs && (
                          <div className="entry-diffs">
                            {entry.field_diffs.map((fd) => (
                              <div key={fd.field} className="field-diff">
                                <span className="diff-field">{fd.field}:</span>
                                <span className="diff-before">{fd.before ?? "(empty)"}</span>
                                <span className="diff-arrow">&rarr;</span>
                                <span className="diff-after">{fd.after ?? "(empty)"}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ))}
                {entriesByStatus[activeSection as keyof typeof entriesByStatus]?.length === 0 && (
                  <div className="tab-placeholder">No {activeSection} entities.</div>
                )}
              </div>

              <div className="import-actions">
                <button type="button" className="import-btn import-btn-primary" onClick={handleCommit} disabled={loading}>
                  {loading ? "Committing..." : "Confirm Import"}
                </button>
                <button type="button" className="import-btn" onClick={handleCancel}>Cancel</button>
              </div>

              {errors.length > 0 && (
                <div className="import-errors">
                  {errors.map((err, i) => <div key={i} className="error-toast">{err}</div>)}
                </div>
              )}
            </div>
          )}

          {/* Result State */}
          {state === "result" && commitResult && (
            <div className="import-result">
              <div className="import-result-title">Import Complete</div>
              <div className="import-result-counts">
                <div className="result-count"><span className="result-num">{commitResult.inserted}</span> inserted</div>
                <div className="result-count"><span className="result-num">{commitResult.updated}</span> updated</div>
                <div className="result-count"><span className="result-num">{commitResult.skipped}</span> skipped</div>
                <div className="result-count"><span className="result-num">{commitResult.flagged_removed}</span> deleted</div>
              </div>
              <Link to="/queue" className="import-btn import-btn-primary">Back to Queue</Link>
            </div>
          )}
          </div>
          )}

          {importMode === "crosswalk" && (
          <div>
          <h1 className="import-title">Import Lineage Crosswalk</h1>

          {cwState === "upload" && (
            <div>
              <div
                className="import-dropzone"
                onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && f.name.endsWith(".csv")) void handleCwFileUpload(f); }}
                onDragOver={(e) => e.preventDefault()}
              >
                {cwLoading ? (
                  <div className="import-loading">Parsing CSV...</div>
                ) : (
                  <>
                    <div className="dropzone-icon">&#x1F4C4;</div>
                    <div className="dropzone-text">
                      Drop a .csv file here or{" "}
                      <label className="dropzone-browse">
                        browse
                        <input type="file" accept=".csv" aria-label="Choose crosswalk CSV file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleCwFileUpload(f); }} hidden />
                      </label>
                    </div>
                    <div className="dropzone-hint">CSV columns: external_id, heear_v2_name, product_team_name, educause_name</div>
                  </>
                )}
              </div>
              {cwErrors.length > 0 && (
                <div className="import-errors">
                  {cwErrors.map((err, i) => <div key={i} className="error-toast">{err}</div>)}
                </div>
              )}
            </div>
          )}

          {cwState === "review" && cwResult && (
            <div>
              <div className="import-summary">
                <div className="summary-item summary-new"><span className="summary-count">{cwResult.matched}</span> Matched</div>
                <div className="summary-item summary-removed"><span className="summary-count">{cwResult.unmatched.length}</span> Unmatched</div>
              </div>

              {cwResult.unmatched.length > 0 && (
                <div className="cw-unmatched">
                  <div className="cw-unmatched-title">Unmatched external IDs (not in database):</div>
                  <div className="cw-unmatched-list">{cwResult.unmatched.join(", ")}</div>
                </div>
              )}

              <table className="quality-table" style={{ marginTop: 16 }}>
                <thead>
                  <tr>
                    <th>External ID</th>
                    <th>OC Title</th>
                    <th>HEEAR 2.0</th>
                    <th>Product Team</th>
                    <th>EDUCAUSE</th>
                  </tr>
                </thead>
                <tbody>
                  {cwResult.preview.map((row) => (
                    <tr key={row.oc_id}>
                      <td><code>{row.external_id}</code></td>
                      <td>{row.title}</td>
                      <td>{row.heear_v2_name ?? "\u2014"}</td>
                      <td>{row.product_team_name ?? "\u2014"}</td>
                      <td>{row.educause_name ?? "\u2014"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="import-actions">
                <button type="button" className="import-btn import-btn-primary" onClick={handleCwCommit} disabled={cwLoading}>
                  {cwLoading ? "Committing..." : `Update ${cwResult.matched} OCs`}
                </button>
                <button type="button" className="import-btn" onClick={() => { setCwResult(null); setCwState("upload"); }}>Cancel</button>
              </div>
            </div>
          )}

          {cwState === "result" && cwCommitResult && (
            <div className="import-result">
              <div className="import-result-title">Crosswalk Import Complete</div>
              <div className="import-result-counts">
                <div className="result-count"><span className="result-num">{cwCommitResult.updated}</span> OCs updated</div>
              </div>
              <Link to="/queue" className="import-btn import-btn-primary">Back to Queue</Link>
            </div>
          )}
          </div>
          )}

        </div>
      </main>
    </div>
  );
}

function groupByStatus(diff: ImportDiff) {
  const all: DiffEntry[] = [];
  for (const entries of Object.values(diff.entities)) {
    all.push(...entries);
  }
  return {
    new: all.filter((e) => e.status === "new"),
    changed: all.filter((e) => e.status === "changed"),
    removed: all.filter((e) => e.status === "removed"),
    unchanged: all.filter((e) => e.status === "unchanged"),
  };
}
