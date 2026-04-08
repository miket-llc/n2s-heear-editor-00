import {
  getHierarchyTree,
  getFullTree,
  getOcDetail,
  getOcChildCounts,
  getBpsByOc,
  getNodeById,
  getCisByOc,
  getDrcsByOc,
  getVsDocument,
  getBcDocument,
  getBpDocument,
} from "../repositories/hierarchy.repository.js";
import { getReviewSummary, getReviewsByEntity } from "../repositories/review.repository.js";
import type { TreeNode } from "../repositories/hierarchy.repository.js";

export async function fetchTree(opts: {
  parentId?: string;
  parentType?: string;
  search?: string;
  full?: boolean;
}): Promise<TreeNode[]> {
  if (opts.full) {
    return getFullTree();
  }
  return getHierarchyTree(opts);
}

export async function fetchOcDetail(id: string) {
  const oc = await getOcDetail(id);
  if (!oc) return null;

  const [childCounts, reviewSummary, bps] = await Promise.all([
    getOcChildCounts(id),
    getReviewSummary(id),
    getBpsByOc(id),
  ]);

  // Get review states for each BP's reviewable fields
  const bpsWithReviews = await Promise.all(
    bps.map(async (bp) => {
      const reviews = await getReviewsByEntity("business_process", bp.id as string);
      return { ...bp, reviews };
    }),
  );

  return {
    ...oc,
    child_counts: childCounts,
    review_summary: reviewSummary,
    business_processes: bpsWithReviews,
  };
}

export async function fetchNodeDetail(type: string, id: string) {
  return getNodeById(type, id);
}

export async function fetchCisByOc(ocId: string) {
  const cis = await getCisByOc(ocId);
  const cisWithReviews = await Promise.all(
    cis.map(async (ci) => {
      const reviews = await getReviewsByEntity("configuration_item", ci.id as string);
      return { ...ci, reviews };
    }),
  );
  return cisWithReviews;
}

export async function fetchDrcsByOc(ocId: string) {
  const drcs = await getDrcsByOc(ocId);
  const drcsWithReviews = await Promise.all(
    drcs.map(async (drc) => {
      const reviews = await getReviewsByEntity("delivery_readiness_checkpoint", drc.id as string);
      return { ...drc, reviews };
    }),
  );
  return drcsWithReviews;
}

export async function fetchVsDocument(id: string) {
  return getVsDocument(id);
}

export async function fetchBcDocument(id: string) {
  return getBcDocument(id);
}

export async function fetchBpDocument(id: string) {
  const doc = await getBpDocument(id);
  if (!doc) return null;

  // Attach reviews to BP, CIs, and DRCs
  const bpReviews = await getReviewsByEntity("business_process", id);
  const cisWithReviews = await Promise.all(
    (doc.configuration_items as Array<Record<string, unknown>>).map(async (ci) => {
      const reviews = await getReviewsByEntity("configuration_item", ci.id as string);
      return { ...ci, reviews };
    }),
  );
  const drcsWithReviews = await Promise.all(
    (doc.delivery_readiness_checkpoints as Array<Record<string, unknown>>).map(async (drc) => {
      const reviews = await getReviewsByEntity("delivery_readiness_checkpoint", drc.id as string);
      return { ...drc, reviews };
    }),
  );

  return {
    ...doc,
    reviews: bpReviews,
    configuration_items: cisWithReviews,
    delivery_readiness_checkpoints: drcsWithReviews,
  };
}
