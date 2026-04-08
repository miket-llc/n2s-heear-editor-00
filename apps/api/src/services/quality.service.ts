import {
  getCoverageMap,
  getFlaggedReviews,
  getHealthData,
} from "../repositories/quality.repository.js";
import type { VsCoverage, FlagEntry, HealthSummary, OcHealth } from "../repositories/quality.repository.js";

export async function fetchCoverage(): Promise<{ value_streams: VsCoverage[] }> {
  const valueStreams = await getCoverageMap();
  return { value_streams: valueStreams };
}

export async function fetchFlags(filters: {
  vsId?: string;
  reviewerId?: string;
}): Promise<{ total: number; flags: FlagEntry[] }> {
  return getFlaggedReviews(filters);
}

export async function fetchHealth(): Promise<{
  summary: HealthSummary;
  ocs: OcHealth[];
}> {
  return getHealthData();
}
