import { useState } from "react";
import { Link } from "react-router-dom";
import { useFullTree } from "../lib/hooks";
import type { TreeNode } from "../lib/hooks";

type ScopeType = "full" | "value_stream" | "business_capability" | "operational_capability";

export function ExportPage() {
  const [scopeType, setScopeType] = useState<ScopeType>("full");
  const [scopeId, setScopeId] = useState("");
  const [region, setRegion] = useState("all");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const { data: tree } = useFullTree();

  const handleExport = async () => {
    setLoading(true);
    try {
      const scope = scopeType === "full"
        ? "full"
        : { type: scopeType, id: scopeId };

      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, region }),
      });

      if (!res.ok) throw new Error(`Export failed: ${res.statusText}`);

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? "heear_export.xlsx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  // Build flat list for scope selector
  const scopeOptions = buildScopeOptions(tree ?? [], scopeType, search);

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="topbar-logo">
          Consulting Toolkit <span className="topbar-logo-dim">Editor</span>
        </div>
        <div className="breadcrumb">
          <Link to="/queue" className="breadcrumb-item breadcrumb-btn">Queue</Link>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <span className="breadcrumb-current">Export</span>
        </div>
        <div className="topbar-spacer" />
      </div>

      <main className="editor-panel" style={{ flex: 1 }}>
        <div className="export-page">
          <h1 className="import-title">Export Workbook</h1>

          {/* Scope selector */}
          <div className="export-section">
            <div className="export-label">Scope</div>
            <div className="export-radios">
              {([
                ["full", "Full Model"],
                ["value_stream", "Value Stream"],
                ["business_capability", "Business Capability"],
                ["operational_capability", "Operational Capability"],
              ] as const).map(([value, label]) => (
                <label key={value} className="export-radio">
                  <input
                    type="radio"
                    name="scope"
                    value={value}
                    checked={scopeType === value}
                    onChange={() => { setScopeType(value); setScopeId(""); }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          {/* Entity selector (when scoped) */}
          {scopeType !== "full" && (
            <div className="export-section">
              <div className="export-label">Select {scopeType.replace(/_/g, " ")}</div>
              <input
                type="text"
                className="nav-search"
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="export-entity-list">
                {scopeOptions.map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    className={`export-entity-option${scopeId === opt.id ? " active" : ""}`}
                    onClick={() => setScopeId(opt.id)}
                  >
                    <span className={`tree-badge badge-${opt.badge}`}>{opt.badge.toUpperCase()}</span>
                    {opt.title}
                  </button>
                ))}
                {scopeOptions.length === 0 && (
                  <div className="tab-placeholder">No matching entities.</div>
                )}
              </div>
            </div>
          )}

          {/* Region filter */}
          <div className="export-section">
            <div className="export-label">Region Filter</div>
            <div className="export-radios">
              {["all", "US", "CA", "UK", "LAC"].map((r) => (
                <label key={r} className="export-radio">
                  <input
                    type="radio"
                    name="region"
                    value={r}
                    checked={region === r}
                    onChange={() => setRegion(r)}
                  />
                  {r === "all" ? "All Regions" : r}
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="import-btn import-btn-primary"
            onClick={handleExport}
            disabled={loading || (scopeType !== "full" && !scopeId)}
          >
            {loading ? "Generating..." : "Export"}
          </button>
        </div>
      </main>
    </div>
  );
}

function buildScopeOptions(
  tree: TreeNode[],
  scopeType: ScopeType,
  search: string,
): Array<{ id: string; title: string; badge: string }> {
  const options: Array<{ id: string; title: string; badge: string }> = [];
  const lowerSearch = search.toLowerCase();

  for (const vs of tree) {
    if (scopeType === "value_stream") {
      if (!search || vs.title.toLowerCase().includes(lowerSearch)) {
        options.push({ id: vs.id, title: vs.title, badge: "vs" });
      }
    }
    for (const bc of vs.children ?? []) {
      if (scopeType === "business_capability") {
        if (!search || bc.title.toLowerCase().includes(lowerSearch)) {
          options.push({ id: bc.id, title: bc.title, badge: "bc" });
        }
      }
      for (const oc of bc.children ?? []) {
        if (scopeType === "operational_capability") {
          if (!search || oc.title.toLowerCase().includes(lowerSearch)) {
            options.push({ id: oc.id, title: oc.title, badge: "oc" });
          }
        }
      }
    }
  }

  return options;
}
