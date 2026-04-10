import { useState, useMemo, useEffect } from "react";
import { useFullTree } from "../lib/hooks";
import { useAppStore } from "../store/app-store";
import type { TreeNode } from "../lib/hooks";
import type { SelectedNode } from "../store/app-store";

interface Props {
  filter: string;
  activeOcId: string | null;
}

const BADGE_CLASS: Record<string, string> = {
  value_stream: "badge-vs",
  business_capability: "badge-bc",
  operational_capability: "badge-oc",
  business_process: "badge-bp",
};

const BADGE_LABEL: Record<string, string> = {
  value_stream: "VS",
  business_capability: "BC",
  operational_capability: "OC",
  business_process: "BP",
};

const READINESS_LABELS: Record<string, string> = {
  draft: "Draft",
  in_review: "In Review",
  reviewed: "Reviewed",
  blessed: "Blessed",
};

const READINESS_INITIALS: Record<string, string> = {
  draft: "D",
  in_review: "R",
  reviewed: "V",
  blessed: "B",
};

function matchesFilter(node: TreeNode, lower: string): boolean {
  if (node.title.toLowerCase().includes(lower)) return true;
  if (node.children?.some((c) => matchesFilter(c, lower))) return true;
  return false;
}

export function HierarchyNavigator({ filter }: Props) {
  const { data: tree, isLoading } = useFullTree();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const selectedNode = useAppStore((s) => s.selectedNode);
  const setSelectedNode = useAppStore((s) => s.setSelectedNode);

  // Auto-expand parents when a node is selected
  useEffect(() => {
    if (!selectedNode || !tree) return;
    const path: string[] = [];
    const findPath = (nodes: TreeNode[], target: string): boolean => {
      for (const node of nodes) {
        if (node.id === target) return true;
        if (node.children && findPath(node.children, target)) {
          path.push(node.id);
          return true;
        }
      }
      return false;
    };
    findPath(tree, selectedNode.id);
    if (path.length > 0) {
      setExpanded((prev) => {
        const next = new Set(prev);
        for (const id of path) next.add(id);
        return next;
      });
    }
  }, [selectedNode, tree]);

  const filteredTree = useMemo(() => {
    if (!tree || !filter) return tree ?? [];
    const lower = filter.toLowerCase();
    return tree.filter((vs) => matchesFilter(vs, lower));
  }, [tree, filter]);

  if (isLoading || !tree) {
    return (
      <div className="nav-skeleton">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton-card" />
        ))}
      </div>
    );
  }

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const hasChildren = (node.children && node.children.length > 0) || node.child_count > 0;
    const isExpanded = expanded.has(node.id);
    const isActive = selectedNode?.id === node.id;
    const isBp = node.type === "business_process";

    const lower = filter.toLowerCase();
    const visibleChildren = filter && node.children
      ? node.children.filter((c) => matchesFilter(c, lower))
      : node.children;

    const handleClick = () => {
      setSelectedNode({
        type: node.type as SelectedNode["type"],
        id: node.id,
      });
      if (hasChildren) {
        if (!expanded.has(node.id)) {
          setExpanded((prev) => new Set(prev).add(node.id));
        }
      }
    };

    return (
      <div key={node.id} role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined} aria-level={depth + 1} aria-label={node.title}>
        <button
          type="button"
          className={`tree-item${isActive ? " tree-active" : ""}`}
          style={{ paddingLeft: `${String(12 + depth * 16)}px` }}
          onClick={handleClick}
          aria-current={isActive ? "true" : undefined}
        >
          {hasChildren ? (
            <button
              type="button"
              className={`tree-chevron${isExpanded ? " open" : ""}`}
              onClick={(e) => { e.stopPropagation(); toggle(node.id); }}
              aria-label={isExpanded ? `Collapse ${node.title}` : `Expand ${node.title}`}
              aria-expanded={isExpanded}
            >
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M7 4l6 6-6 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          ) : (
            <span className="tree-chevron" aria-hidden="true" />
          )}
          <span className={`tree-type-hint ${BADGE_CLASS[node.type] ?? ""}`}>
            {BADGE_LABEL[node.type] ?? ""}
          </span>
          <span className="tree-label">{node.title}</span>
          {node.type === "operational_capability" && node.readiness_state && (
            <span
              className={`tree-readiness-dot readiness-${node.readiness_state}`}
              title={READINESS_LABELS[node.readiness_state] ?? ""}
            >
              {READINESS_INITIALS[node.readiness_state] ?? ""}
            </span>
          )}
          {/* Density indicators for BPs */}
          {isBp && (node.ci_count ?? 0) > 0 && (
            <span className="tree-density" title={`${String(node.ci_count)} CIs, ${String(node.drc_count ?? 0)} DRCs`}>
              {node.ci_count}/{node.drc_count ?? 0}
            </span>
          )}
          {isBp && (node.story_count ?? 0) > 0 && (
            <span className="tree-story-count" title={`${String(node.story_count)} stories`}>
              {node.story_count}
            </span>
          )}
          {!isBp && node.child_count > 0 && (
            <span className="tree-count" aria-label={`${String(node.child_count)} children`}>{node.child_count}</span>
          )}
        </button>
        {isExpanded && visibleChildren && (
          <div role="group">
            {visibleChildren.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return <div role="tree" aria-label="Hierarchy navigation">{filteredTree.map((vs) => renderNode(vs, 0))}</div>;
}
