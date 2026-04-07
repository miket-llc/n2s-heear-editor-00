import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useFullTree } from "../lib/hooks";
import type { TreeNode } from "../lib/hooks";

interface Props {
  filter: string;
  activeOcId: string | null;
}

const BADGE_CLASS: Record<string, string> = {
  value_stream: "badge-vs",
  business_capability: "badge-bc",
  operational_capability: "badge-oc",
};

const BADGE_LABEL: Record<string, string> = {
  value_stream: "VS",
  business_capability: "BC",
  operational_capability: "OC",
};

function matchesFilter(node: TreeNode, lower: string): boolean {
  if (node.title.toLowerCase().includes(lower)) return true;
  if (node.children?.some((c) => matchesFilter(c, lower))) return true;
  return false;
}

export function HierarchyNavigator({ filter, activeOcId }: Props) {
  const { data: tree, isLoading } = useFullTree();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const navigate = useNavigate();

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
    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = expanded.has(node.id);
    const isOc = node.type === "operational_capability";
    const isActive = isOc && node.id === activeOcId;

    // Apply filter at child levels
    const lower = filter.toLowerCase();
    const visibleChildren = filter && node.children
      ? node.children.filter((c) => matchesFilter(c, lower))
      : node.children;

    return (
      <div key={node.id}>
        <button
          type="button"
          className={`tree-item${isActive ? " tree-active" : ""}`}
          style={{ paddingLeft: `${String(12 + depth * 16)}px` }}
          onClick={() => {
            if (isOc) {
              navigate(`/oc/${node.id}`);
            } else if (hasChildren) {
              toggle(node.id);
            }
          }}
        >
          {hasChildren && (
            <span className={`tree-chevron${isExpanded ? " open" : ""}`}>
              &#x25B8;
            </span>
          )}
          {!hasChildren && <span className="tree-chevron" />}
          <span className={`tree-badge ${BADGE_CLASS[node.type] ?? ""}`}>
            {BADGE_LABEL[node.type] ?? ""}
          </span>
          <span className="tree-label">{node.title}</span>
          {node.child_count > 0 && (
            <span className="tree-count">{node.child_count}</span>
          )}
        </button>
        {isExpanded && visibleChildren?.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  return <>{filteredTree.map((vs) => renderNode(vs, 0))}</>;
}
