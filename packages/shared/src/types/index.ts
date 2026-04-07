export const ENTITY_TYPES = [
  "value_stream",
  "business_capability",
  "operational_capability",
  "business_process",
  "configuration_item",
  "delivery_readiness_checkpoint",
  "screen_object",
  "integration_point",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export const REGION_CODES = ["US", "CA", "UK", "LAC"] as const;
export type RegionCode = (typeof REGION_CODES)[number];

export const HEEAR_ID_PREFIXES: Record<EntityType, string> = {
  value_stream: "VS",
  business_capability: "BC",
  operational_capability: "OC",
  business_process: "BP",
  configuration_item: "CI",
  delivery_readiness_checkpoint: "DRC",
  screen_object: "SO",
  integration_point: "IP",
};
