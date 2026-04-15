import { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  useQualityCoverage,
  useQualityFlags,
  useQualityHealth,
} from "../lib/hooks";
import type {
  VsCoverage,
  BcCoverage,
  FlagEntry,
  OcHealth,
  HealthSummary,
} from "../lib/hooks";

type QualityTab = "coverage" | "flags" | "health";

function completenessColor(pct: number): string {
  if (pct === 0) return "#f43f5e";
  if (pct < 25) return "#f97316";
  if (pct < 75) return "#f59e0b";
  if (pct < 100) return "#38bdf8";
  return "#10b981";
}

function formatFieldName(name: string): string {
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// --- Coverage Map ---

function CoverageMap({ data }: { data: VsCoverage[] }) {
  const navigate = useNavigate();

  const handleCellClick = (bc: BcCoverage) => {
    navigate("/queue", { state: { navigatorMode: "hierarchy", expandBcId: bc.id } });
  };

  return (
    <div className="quality-coverage">
      <table className="quality-heatmap">
        <tbody>
          {data.map((vs) => (
            <tr key={vs.id}>
              <td className="heatmap-vs-label">
                {vs.title}
                <span className="heatmap-vs-pct">{vs.completeness_pct}%</span>
              </td>
              {vs.business_capabilities.map((bc) => (
                <td key={bc.id} className="heatmap-cell" style={{ backgroundColor: completenessColor(bc.completeness_pct) }}>
                  <button
                    type="button"
                    className="quality-heatmap-btn"
                    title={`${bc.title}\n${vs.title}\n${bc.confirmed_count}/${bc.total_count} confirmed\n${bc.flag_count} flagged\n${bc.completeness_pct}%`}
                    aria-label={`Open ${bc.title} in ${vs.title}. ${bc.completeness_pct}% complete, ${bc.flag_count} flagged.`}
                    onClick={() => handleCellClick(bc)}
                  >
                    {bc.completeness_pct}%
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Flag Queue ---

function FlagQueue({ data }: { data: { total: number; flags: FlagEntry[] } }) {
  const navigate = useNavigate();
  const [vsFilter, setVsFilter] = useState("all");
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [sortBy, setSortBy] = useState<"location" | "date" | "reviewer">("location");

  const vsOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of data.flags) {
      if (f.location.vs_title) set.add(f.location.vs_title);
    }
    return Array.from(set).sort();
  }, [data.flags]);

  const filtered = useMemo(() => {
    let flags = data.flags;
    if (vsFilter !== "all") {
      flags = flags.filter((f) => f.location.vs_title === vsFilter);
    }
    if (sortBy === "date") {
      flags = [...flags].sort((a, b) => new Date(b.reviewed_at).getTime() - new Date(a.reviewed_at).getTime());
    } else if (sortBy === "reviewer") {
      flags = [...flags].sort((a, b) => a.reviewer.name.localeCompare(b.reviewer.name));
    }
    return flags;
  }, [data.flags, vsFilter, sortBy]);

  const toggleExpand = (idx: number) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="quality-flags">
      <div className="quality-filters">
        <select
          className="quality-filter-select"
          value={vsFilter}
          aria-label="Filter flags by value stream"
          onChange={(e) => setVsFilter(e.target.value)}
        >
          <option value="all">All Value Streams</option>
          {vsOptions.map((vs) => (
            <option key={vs} value={vs}>{vs}</option>
          ))}
        </select>
        <select
          className="quality-filter-select"
          value={sortBy}
          aria-label="Sort flagged items"
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
        >
          <option value="location">Sort by Location</option>
          <option value="date">Sort by Date (newest)</option>
          <option value="reviewer">Sort by Reviewer</option>
        </select>
      </div>
      <table className="quality-table">
        <thead>
          <tr>
            <th>Location</th>
            <th>Field</th>
            <th>Flag Note</th>
            <th>Flagged By</th>
            <th>Flagged At</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((flag, idx) => {
            const loc = flag.location;
            const breadcrumb = [loc.vs_title, loc.bc_title, loc.oc_title, loc.bp_title]
              .filter(Boolean)
              .join(" \u203A ");
            const expanded = expandedRows.has(idx);

            return (
              <tr key={`${flag.entity_id}-${flag.field_name}`}>
                <td className="flag-location">{breadcrumb}</td>
                <td>{formatFieldName(flag.field_name)}</td>
                <td className="flag-note-cell">
                  <div className={`flag-note-text${expanded ? " expanded" : ""}`}>
                    {flag.flag_note ?? ""}
                  </div>
                  {flag.flag_note && flag.flag_note.length > 100 && (
                    <button
                      type="button"
                      className="flag-note-toggle"
                      onClick={() => toggleExpand(idx)}
                    >
                      {expanded ? "Show less" : "Show more"}
                    </button>
                  )}
                </td>
                <td>{flag.reviewer.name}</td>
                <td>{timeAgo(flag.reviewed_at)}</td>
                <td>
                  <button
                    type="button"
                    className="flag-open-btn"
                    onClick={() => navigate(`/oc/${loc.oc_id}`)}
                  >
                    Open
                  </button>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={6} className="tab-placeholder">No flagged items.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// --- Model Health ---

interface MetricCardProps {
  label: string;
  count: number;
  total: number;
  noun: string;
}

function MetricCard({ label, count, total, noun }: MetricCardProps) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  const color = count > 0 ? "#f59e0b" : "#10b981";
  return (
    <div className="health-card" style={{ borderColor: color }}>
      <div className="health-card-count" style={{ color }}>{count}</div>
      <div className="health-card-label">{label}</div>
      <div className="health-card-detail">
        {count} of {total} {noun} &mdash; {pct}%
      </div>
    </div>
  );
}

function ModelHealth({ summary, ocs }: { summary: HealthSummary; ocs: OcHealth[] }) {
  const navigate = useNavigate();
  const [sortCol, setSortCol] = useState<keyof OcHealth>("completeness_pct");
  const [sortAsc, setSortAsc] = useState(true);

  const handleSort = (col: keyof OcHealth) => {
    if (sortCol === col) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(col);
      setSortAsc(true);
    }
  };

  const sorted = useMemo(() => {
    return [...ocs].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (typeof av === "number" && typeof bv === "number") {
        return sortAsc ? av - bv : bv - av;
      }
      if (typeof av === "boolean" && typeof bv === "boolean") {
        return sortAsc ? (av === bv ? 0 : av ? 1 : -1) : (av === bv ? 0 : av ? -1 : 1);
      }
      return sortAsc
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [ocs, sortCol, sortAsc]);

  const sortIndicator = (col: keyof OcHealth) =>
    sortCol === col ? (sortAsc ? " \u25B2" : " \u25BC") : "";

  return (
    <div className="quality-health">
      <div className="health-cards">
        <MetricCard label="OCs with no BPs" count={summary.ocs_without_bps} total={summary.total_ocs} noun="OCs" />
        <MetricCard label="BPs with no CIs" count={summary.bps_without_cis} total={summary.total_bps} noun="BPs" />
        <MetricCard label="BPs with no DRCs" count={summary.bps_without_drcs} total={summary.total_bps} noun="BPs" />
        <MetricCard label="BPs with null description" count={summary.bps_null_description} total={summary.total_bps} noun="BPs" />
        <MetricCard label="BPs with null notes" count={summary.bps_null_notes} total={summary.total_bps} noun="BPs" />
        <MetricCard label="OCs with null lineage" count={summary.ocs_null_lineage} total={summary.total_ocs} noun="OCs" />
      </div>

      <table className="quality-table">
        <thead>
          <tr>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("title")}>OC Title{sortIndicator("title")}</button></th>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("bp_count")}>BPs{sortIndicator("bp_count")}</button></th>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("avg_ci_per_bp")}>Avg CI/BP{sortIndicator("avg_ci_per_bp")}</button></th>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("avg_drc_per_bp")}>Avg DRC/BP{sortIndicator("avg_drc_per_bp")}</button></th>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("has_lineage")}>Lineage{sortIndicator("has_lineage")}</button></th>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("completeness_pct")}>Review %{sortIndicator("completeness_pct")}</button></th>
            <th className="sortable"><button type="button" className="quality-sort-btn" onClick={() => handleSort("flag_count")}>Flags{sortIndicator("flag_count")}</button></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((oc) => (
            <tr key={oc.id} className="clickable-row">
              <td>
                <button type="button" className="quality-row-link" onClick={() => navigate(`/oc/${oc.id}`)}>
                  {oc.title}
                </button>
              </td>
              <td>{oc.bp_count}</td>
              <td>{oc.avg_ci_per_bp}</td>
              <td>{oc.avg_drc_per_bp}</td>
              <td>{oc.has_lineage ? "Yes" : "No"}</td>
              <td>
                <span style={{ color: completenessColor(oc.completeness_pct) }}>
                  {oc.completeness_pct}%
                </span>
              </td>
              <td>{oc.flag_count > 0 ? <span className="flag-badge">{oc.flag_count}</span> : 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Main Page ---

export function QualityPage() {
  const [activeTab, setActiveTab] = useState<QualityTab>("coverage");
  const coverage = useQualityCoverage();
  const flags = useQualityFlags();
  const health = useQualityHealth();

  const isLoading = coverage.isLoading || flags.isLoading || health.isLoading;

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="topbar-logo">
          Consulting Toolkit <span className="topbar-logo-dim">Editor</span>
        </div>
        <div className="breadcrumb">
          <Link to="/queue" className="breadcrumb-item breadcrumb-btn">Queue</Link>
          <span className="breadcrumb-sep">&rsaquo;</span>
          <span className="breadcrumb-current">Quality Dashboard</span>
        </div>
        <div className="topbar-spacer" />
        <div className="topbar-nav">
          <Link to="/import" className="topbar-nav-link">Import</Link>
          <Link to="/export" className="topbar-nav-link">Export</Link>
          <Link to="/quality" className="topbar-nav-link topbar-nav-active">Quality</Link>
        </div>
      </div>

      <main className="editor-panel" style={{ flex: 1 }}>
        <div className="quality-page">
          <div className="quality-tabs">
            <button
              type="button"
              className={`quality-tab${activeTab === "coverage" ? " active" : ""}`}
              onClick={() => setActiveTab("coverage")}
            >
              Coverage Map
            </button>
            <button
              type="button"
              className={`quality-tab${activeTab === "flags" ? " active" : ""}`}
              onClick={() => setActiveTab("flags")}
            >
              Flags{flags.data ? ` (${flags.data.total})` : ""}
            </button>
            <button
              type="button"
              className={`quality-tab${activeTab === "health" ? " active" : ""}`}
              onClick={() => setActiveTab("health")}
            >
              Model Health
            </button>
          </div>

          {isLoading && (
            <div className="quality-loading">
              <div className="quality-skeleton" />
              <div className="quality-skeleton" />
              <div className="quality-skeleton" />
            </div>
          )}

          {!isLoading && activeTab === "coverage" && (
            coverage.error
              ? <div className="quality-error">Failed to load coverage data.</div>
              : coverage.data && <CoverageMap data={coverage.data.value_streams} />
          )}

          {!isLoading && activeTab === "flags" && (
            flags.error
              ? <div className="quality-error">Failed to load flag data.</div>
              : flags.data && <FlagQueue data={flags.data} />
          )}

          {!isLoading && activeTab === "health" && (
            health.error
              ? <div className="quality-error">Failed to load health data.</div>
              : health.data && <ModelHealth summary={health.data.summary} ocs={health.data.ocs} />
          )}
        </div>
      </main>
    </div>
  );
}
