import { useState, useMemo } from "react";
import { Activity } from "lucide-react";
import { useFullTree, useQualityHealth } from "../lib/hooks";
import type { TreeNode } from "../lib/hooks";

interface Props {
  onScopeChange: (scope: { type: "all" | "vs" | "bc"; id?: string; title?: string }) => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
}

const TABS = [
  { id: "orphans", label: "Orphans" },
  { id: "gaps", label: "Gaps" },
  { id: "imports", label: "Import Log" },
];

export function HealSidebar({ onScopeChange, activeTab, onTabChange }: Props) {
  const { data: tree } = useFullTree();
  const { data: health } = useQualityHealth();
  const [expandedVs, setExpandedVs] = useState<Set<string>>(new Set());

  // Index health data by OC id
  const ocHealthMap = useMemo(() => {
    const map = new Map<string, { completeness_pct: number; flag_count: number; bp_count: number; has_lineage: boolean }>();
    if (health?.ocs) {
      for (const oc of health.ocs) {
        map.set(oc.id, oc);
      }
    }
    return map;
  }, [health]);

  // Compute health badges per VS and BC
  const vsHealth = useMemo(() => {
    if (!tree || !health) return new Map<string, { gaps: number; flags: number }>();
    const map = new Map<string, { gaps: number; flags: number }>();
    for (const vs of tree) {
      let gaps = 0;
      let flags = 0;
      for (const bc of vs.children ?? []) {
        for (const oc of bc.children ?? []) {
          const h = ocHealthMap.get(oc.id);
          if (h) {
            if (!h.has_lineage) gaps++;
            if (h.bp_count === 0) gaps++;
            flags += h.flag_count;
          }
        }
      }
      map.set(vs.id, { gaps, flags });
    }
    return map;
  }, [tree, health, ocHealthMap]);

  const toggleVs = (id: string) => {
    setExpandedVs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="navigator heal-sidebar">
      <div className="heal-sidebar-header">
        <Activity size={16} strokeWidth={1.75} />
        <span>Heal</span>
      </div>

      {/* Tabs */}
      <div className="heal-sidebar-tabs" role="tablist" aria-label="Heal views">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            id={`heal-sidebar-tab-${tab.id}`}
            role="tab"
            className={`heal-sidebar-tab${activeTab === tab.id ? " active" : ""}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`heal-sidebar-panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => onTabChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Scope filter */}
      <div className="heal-sidebar-scope">
        <button
          type="button"
          className="heal-scope-btn active"
          onClick={() => onScopeChange({ type: "all" })}
        >
          All
        </button>
      </div>

      {/* Health-annotated tree */}
      <div className="heal-sidebar-tree">
        {tree?.map((vs) => {
          const vH = vsHealth.get(vs.id);
          const isExpanded = expandedVs.has(vs.id);
          return (
            <div key={vs.id} className="heal-tree-vs">
              <button
                type="button"
                className="heal-tree-row"
                onClick={() => {
                  toggleVs(vs.id);
                  onScopeChange({ type: "vs", id: vs.id, title: vs.title });
                }}
              >
                <span className="tree-badge badge-vs">VS</span>
                <span className="heal-tree-label">{vs.title}</span>
                <span className="heal-tree-badges">
                  {(vH?.gaps ?? 0) > 0 && (
                    <span className="heal-badge heal-badge-gap" title={`${String(vH?.gaps)} gaps`}>{vH?.gaps}</span>
                  )}
                  {(vH?.flags ?? 0) > 0 && (
                    <span className="heal-badge heal-badge-flag" title={`${String(vH?.flags)} flags`}>{vH?.flags}</span>
                  )}
                  {(vH?.gaps ?? 0) === 0 && (vH?.flags ?? 0) === 0 && (
                    <span className="heal-badge heal-badge-ok" title="Healthy">&#10003;</span>
                  )}
                </span>
              </button>
              {isExpanded && (
                <div className="heal-tree-children">
                  {(vs.children ?? []).map((bc) => (
                    <BcRow
                      key={bc.id}
                      bc={bc}
                      ocHealthMap={ocHealthMap}
                      onScopeChange={onScopeChange}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function BcRow({
  bc,
  ocHealthMap,
  onScopeChange,
}: {
  bc: TreeNode;
  ocHealthMap: Map<string, { completeness_pct: number; flag_count: number; bp_count: number; has_lineage: boolean }>;
  onScopeChange: (scope: { type: "all" | "vs" | "bc"; id?: string; title?: string }) => void;
}) {
  let gaps = 0;
  let flags = 0;
  for (const oc of bc.children ?? []) {
    const h = ocHealthMap.get(oc.id);
    if (h) {
      if (!h.has_lineage) gaps++;
      if (h.bp_count === 0) gaps++;
      flags += h.flag_count;
    }
  }

  return (
    <button
      type="button"
      className="heal-tree-row heal-tree-bc"
      onClick={() => onScopeChange({ type: "bc", id: bc.id, title: bc.title })}
    >
      <span className="tree-badge badge-bc">BC</span>
      <span className="heal-tree-label">{bc.title}</span>
      <span className="heal-tree-badges">
        {gaps > 0 && <span className="heal-badge heal-badge-gap">{gaps}</span>}
        {flags > 0 && <span className="heal-badge heal-badge-flag">{flags}</span>}
        {gaps === 0 && flags === 0 && <span className="heal-badge heal-badge-ok">&#10003;</span>}
      </span>
    </button>
  );
}
