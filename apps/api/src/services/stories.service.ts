import {
  getStoriesByOc,
  getStoriesByBp,
  getStoryCountByOc,
  getStoryCountByBp,
} from "../repositories/stories.repository.js";

export async function fetchStoriesByOc(
  ocId: string,
  opts: { limit: number; offset: number; module?: string; triage_action?: string },
) {
  return getStoriesByOc(ocId, opts);
}

export async function fetchStoriesByBp(
  bpId: string,
  opts: { limit: number; offset: number },
) {
  return getStoriesByBp(bpId, opts);
}

export async function fetchStoryCountByOc(ocId: string) {
  return getStoryCountByOc(ocId);
}

export async function fetchStoryCountByBp(bpId: string) {
  return getStoryCountByBp(bpId);
}
