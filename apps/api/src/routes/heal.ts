import type { FastifyInstance } from "fastify";
import {
  fetchHealthPulse,
  fetchOrphanClusters,
  resolveCluster,
  resolveBulkConfident,
  undoClusterResolution,
  fetchGapMatrix,
  fetchImportLog,
} from "../services/heal.service.js";

export async function healRoutes(app: FastifyInstance): Promise<void> {
  // ─── Health Pulse ──────────────────────────────────────────────────────────
  app.get("/heal/health-pulse", async () => {
    return fetchHealthPulse();
  });

  // ─── Orphan Clusters ───────────────────────────────────────────────────────
  app.get("/heal/orphan-clusters", async () => {
    return fetchOrphanClusters();
  });

  // ─── Resolve Single Cluster ────────────────────────────────────────────────
  app.post<{
    Body: {
      slug: string;
      resolution: "matched" | "new_oc" | "deprecated" | "split" | "manual";
      target_oc_id: string | null;
    };
  }>("/heal/resolve-orphan-cluster", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const { slug, resolution, target_oc_id } = request.body;
    return resolveCluster({ slug, resolution, targetOcId: target_oc_id, userId: user.id });
  });

  // ─── Bulk Resolve Confident Clusters ───────────────────────────────────────
  app.post<{
    Body: { min_confidence: number };
  }>("/heal/resolve-all-confident", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const { min_confidence } = request.body;
    return resolveBulkConfident({ minConfidence: min_confidence, userId: user.id });
  });

  // ─── Undo Resolution ──────────────────────────────────────────────────────
  app.post<{
    Body: { slug: string };
  }>("/heal/undo-resolution", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "Authentication required" });
    const { slug } = request.body;
    return undoClusterResolution({ slug, userId: user.id });
  });

  // ─── Gap Heatmap ──────────────────────────────────────────────────────────
  app.get("/heal/gaps", async () => {
    return fetchGapMatrix();
  });

  // ─── Import Log ───────────────────────────────────────────────────────────
  app.get("/heal/import-log", async () => {
    return fetchImportLog();
  });
}
