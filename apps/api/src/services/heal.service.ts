import {
  getHealthPulse,
  saveHealthSnapshot,
  getOrphanClusters,
  resolveOrphanCluster,
  resolveAllConfident,
  undoResolution,
  getGapMatrix,
  getImportLog,
} from "../repositories/heal.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";
import type { HealthPulse, OrphanCluster, GapMatrix, ImportLogEntry } from "../repositories/heal.repository.js";

export async function fetchHealthPulse(): Promise<HealthPulse> {
  const pulse = await getHealthPulse();
  // Save today's snapshot (idempotent)
  await saveHealthSnapshot(pulse);
  return pulse;
}

export async function fetchOrphanClusters(): Promise<OrphanCluster[]> {
  return getOrphanClusters();
}

export async function resolveCluster(params: {
  slug: string;
  resolution: "matched" | "new_oc" | "deprecated" | "split" | "manual";
  targetOcId: string | null;
  userId: string;
}): Promise<{ resolved_count: number }> {
  const count = await resolveOrphanCluster(params);

  await writeAuditLog({
    userId: params.userId,
    entityType: "orphan_cluster",
    entityId: params.slug,
    operation: "UPDATE",
    oldValues: null,
    newValues: {
      resolution: params.resolution,
      target_oc_id: params.targetOcId,
      resolved_count: count,
    },
  });

  return { resolved_count: count };
}

export async function resolveBulkConfident(params: {
  minConfidence: number;
  userId: string;
}): Promise<{ resolved_count: number; slugs: string[] }> {
  const result = await resolveAllConfident(params);

  await writeAuditLog({
    userId: params.userId,
    entityType: "orphan_bulk",
    entityId: "bulk-resolve",
    operation: "UPDATE",
    oldValues: null,
    newValues: {
      min_confidence: params.minConfidence,
      resolved_count: result.resolved_count,
      slugs: result.slugs,
    },
  });

  return result;
}

export async function undoClusterResolution(params: {
  slug: string;
  userId: string;
}): Promise<{ restored_count: number }> {
  const count = await undoResolution({ slug: params.slug });

  await writeAuditLog({
    userId: params.userId,
    entityType: "orphan_cluster",
    entityId: params.slug,
    operation: "UPDATE",
    oldValues: { resolution: "matched" },
    newValues: { resolution: null },
  });

  return { restored_count: count };
}

export async function fetchGapMatrix(): Promise<GapMatrix> {
  return getGapMatrix();
}

export async function fetchImportLog(): Promise<ImportLogEntry[]> {
  return getImportLog();
}
