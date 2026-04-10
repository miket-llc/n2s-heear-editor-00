import { useState } from "react";
import { CheckCircle, Search, AlertTriangle, Undo2 } from "lucide-react";
import {
  useOrphanClusters,
  useResolveOrphanCluster,
  useResolveBulkConfident,
  useUndoOrphanResolution,
} from "../lib/hooks";
import type { OrphanCluster } from "../lib/hooks";

export function OrphanWorkspace() {
  const { data: clusters, isLoading } = useOrphanClusters();
  const resolveMutation = useResolveOrphanCluster();
  const bulkResolveMutation = useResolveBulkConfident();
  const undoMutation = useUndoOrphanResolution();
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [recentlyResolved, setRecentlyResolved] = useState<Set<string>>(new Set());

  if (isLoading || !clusters) {
    return (
      <div className="orphan-loading">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton-card" style={{ height: "80px" }} />
        ))}
      </div>
    );
  }

  if (clusters.length === 0 && recentlyResolved.size === 0) {
    return (
      <div className="orphan-empty">
        <CheckCircle size={40} strokeWidth={1.25} />
        <div className="orphan-empty-title">All Clear</div>
        <div className="orphan-empty-hint">No orphaned entities in the model.</div>
      </div>
    );
  }

  const highConfidence = clusters.filter((c) => c.candidate_match_score >= 0.9);

  const totalEntities = clusters.reduce((sum, c) => sum + c.entity_count, 0);

  const handleBulkResolve = () => {
    bulkResolveMutation.mutate({ min_confidence: 0.9 }, {
      onSuccess: (result) => {
        setRecentlyResolved((prev) => {
          const next = new Set(prev);
          for (const s of result.slugs) next.add(s);
          return next;
        });
      },
    });
  };

  const handleResolve = (slug: string, targetOcId: string | null) => {
    resolveMutation.mutate(
      { slug, resolution: "matched", target_oc_id: targetOcId },
      {
        onSuccess: () => {
          setRecentlyResolved((prev) => new Set(prev).add(slug));
        },
      },
    );
  };

  const handleUndo = (slug: string) => {
    undoMutation.mutate({ slug }, {
      onSuccess: () => {
        setRecentlyResolved((prev) => {
          const next = new Set(prev);
          next.delete(slug);
          return next;
        });
      },
    });
  };

  return (
    <div className="orphan-workspace">
      {/* Summary bar */}
      <div className="orphan-summary">
        <div className="orphan-summary-stat">
          <span className="orphan-summary-count">{clusters.length}</span> clusters
        </div>
        <div className="orphan-summary-stat">
          <span className="orphan-summary-count">{totalEntities.toLocaleString()}</span> entities
        </div>
        {highConfidence.length > 0 && (
          <button
            type="button"
            className="orphan-bulk-btn"
            onClick={handleBulkResolve}
            disabled={bulkResolveMutation.isPending}
          >
            <CheckCircle size={14} />
            {bulkResolveMutation.isPending
              ? "Resolving..."
              : `Assign all ${String(highConfidence.length)} clusters >90% confidence`}
          </button>
        )}
      </div>

      {/* Recently resolved (with undo) */}
      {recentlyResolved.size > 0 && (
        <div className="orphan-resolved-banner">
          <CheckCircle size={14} />
          {recentlyResolved.size} cluster{recentlyResolved.size > 1 ? "s" : ""} resolved this session
          {[...recentlyResolved].slice(0, 3).map((slug) => (
            <button
              key={slug}
              type="button"
              className="orphan-undo-btn"
              onClick={() => handleUndo(slug)}
              disabled={undoMutation.isPending}
            >
              <Undo2 size={12} /> undo {slug}
            </button>
          ))}
        </div>
      )}

      {/* Cluster grid */}
      <div className="orphan-clusters">
        {clusters.map((cluster) => (
          <ClusterCard
            key={cluster.source_slug}
            cluster={cluster}
            isExpanded={expandedSlug === cluster.source_slug}
            onToggle={() => setExpandedSlug(
              expandedSlug === cluster.source_slug ? null : cluster.source_slug,
            )}
            onResolve={handleResolve}
          />
        ))}
      </div>

      {/* Legend */}
      <div className="orphan-legend">
        <span className="orphan-legend-item">
          <span className="orphan-legend-dot orphan-conf-high" /> &gt;90% match
        </span>
        <span className="orphan-legend-item">
          <span className="orphan-legend-dot orphan-conf-med" /> 70–90% match
        </span>
        <span className="orphan-legend-item">
          <span className="orphan-legend-dot orphan-conf-low" /> &lt;70% match
        </span>
      </div>
    </div>
  );
}

function ClusterCard({
  cluster,
  isExpanded,
  onToggle,
  onResolve,
}: {
  cluster: OrphanCluster;
  isExpanded: boolean;
  onToggle: () => void;
  onResolve: (slug: string, targetOcId: string | null) => void;
}) {
  const score = cluster.candidate_match_score;
  const confClass = score >= 0.9 ? "orphan-conf-high" : score >= 0.7 ? "orphan-conf-med" : "orphan-conf-low";
  const confLabel = score >= 0.9 ? "Assign" : score >= 0.7 ? "Review" : "Investigate";
  const ConfIcon = score >= 0.9 ? CheckCircle : score >= 0.7 ? Search : AlertTriangle;

  // Scale block height by entity count (min 60, max 140)
  const blockHeight = Math.min(140, Math.max(60, 40 + cluster.entity_count * 0.3));

  return (
    <div className={`orphan-cluster ${confClass}${isExpanded ? " orphan-cluster-expanded" : ""}`}>
      <div
        className="orphan-cluster-main"
        style={{ minHeight: `${String(blockHeight)}px` }}
      >
        <div className="orphan-cluster-conf-bar" />
        <button
          type="button"
          className="orphan-cluster-body"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-label={`${isExpanded ? "Collapse" : "Expand"} orphan cluster ${cluster.source_slug}`}
        >
          <div className="orphan-cluster-slug">{cluster.source_slug}</div>
          <div className="orphan-cluster-meta">
            <span className="orphan-cluster-count">{cluster.entity_count}</span>{" "}
            {cluster.entity_type.replace(/_/g, " ")}{cluster.entity_count > 1 ? "s" : ""}
          </div>
          {cluster.candidate_match_label && (
            <div className="orphan-cluster-match">
              Best match: <strong>{cluster.candidate_match_label}</strong>
              <span className="orphan-cluster-score">({Math.round(score * 100)}%)</span>
            </div>
          )}
        </button>
        <button
          type="button"
          className={`orphan-cluster-action ${confClass}`}
          onClick={(e) => {
            e.stopPropagation();
            if (score >= 0.9) {
              onResolve(cluster.source_slug, cluster.candidate_oc_id);
            } else {
              onToggle();
            }
          }}
        >
          <ConfIcon size={14} /> {confLabel}
        </button>
      </div>
      {isExpanded && (
        <div className="orphan-cluster-detail">
          <div className="orphan-detail-section">
            <div className="orphan-detail-heading">Orphaned Entities</div>
            <div className="orphan-detail-samples">
              {cluster.sample_entities.map((e, i) => (
                <div key={i} className="orphan-sample-row">
                  <code>{e.external_id}</code>
                </div>
              ))}
              {cluster.entity_count > 5 && (
                <div className="orphan-sample-more">
                  +{cluster.entity_count - 5} more
                </div>
              )}
            </div>
          </div>
          {cluster.candidate_match_label && (
            <div className="orphan-detail-section">
              <div className="orphan-detail-heading">Candidate Match</div>
              <div className="orphan-detail-candidate">
                <div className="orphan-candidate-title">{cluster.candidate_match_label}</div>
                <div className="orphan-candidate-id">{cluster.candidate_oc_external_id}</div>
                <div className="orphan-candidate-score">Confidence: {Math.round(score * 100)}%</div>
                <button
                  type="button"
                  className="orphan-assign-btn"
                  onClick={() => onResolve(cluster.source_slug, cluster.candidate_oc_id)}
                >
                  <CheckCircle size={14} /> Assign to this OC
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
