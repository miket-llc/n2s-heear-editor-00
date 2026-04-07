import { z } from "zod";

// --- Value Stream ---
export const ValueStreamSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  title: z.string().min(1),
  description: z.string().nullable(),
  mission_statement: z.string().nullable(),
  display_order: z.number().int(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ValueStream = z.infer<typeof ValueStreamSchema>;
export const ValueStreamCreateSchema = ValueStreamSchema.omit({
  id: true,
  external_id: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
});
export const ValueStreamUpdateSchema = ValueStreamCreateSchema.partial();

// --- Business Capability ---
export const BusinessCapabilitySchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  value_stream_id: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().nullable(),
  methodology_stage: z.string().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type BusinessCapability = z.infer<typeof BusinessCapabilitySchema>;
export const BusinessCapabilityCreateSchema = BusinessCapabilitySchema.omit({
  id: true,
  external_id: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
});
export const BusinessCapabilityUpdateSchema =
  BusinessCapabilityCreateSchema.partial();

// --- Operational Capability ---
export const OperationalCapabilitySchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  business_capability_id: z.string().uuid(),
  parent_oc_id: z.string().uuid().nullable(),
  title: z.string().min(1),
  description: z.string().nullable(),
  heear_v2_name: z.string().nullable(),
  product_team_name: z.string().nullable(),
  educause_name: z.string().nullable(),
  quality_score: z.number().int().min(0).max(100).nullable(),
  sme_review_status: z
    .enum(["pending", "in_review", "approved", "rejected"])
    .nullable(),
  cpto_crosswalk: z.string().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type OperationalCapability = z.infer<
  typeof OperationalCapabilitySchema
>;
export const OperationalCapabilityCreateSchema =
  OperationalCapabilitySchema.omit({
    id: true,
    deleted_at: true,
    created_at: true,
    updated_at: true,
  });
export const OperationalCapabilityUpdateSchema =
  OperationalCapabilityCreateSchema.partial();

// --- Business Process (direct child of OC; group_label replaces BPG tier) ---
export const BusinessProcessSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  operational_capability_id: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  workflow_steps: z.string().nullable(),
  screens_objects_summary: z.string().nullable(),
  group_label: z.string().nullable(),
  bpmn_source: z.string().nullable(),
  banner_form_codes: z.string().nullable(),
  colleague_form_codes: z.string().nullable(),
  bpmn_status_id: z.string().uuid().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type BusinessProcess = z.infer<typeof BusinessProcessSchema>;
export const BusinessProcessCreateSchema = BusinessProcessSchema.omit({
  id: true,
  external_id: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
});
export const BusinessProcessUpdateSchema =
  BusinessProcessCreateSchema.partial();

// --- Configuration Item ---
export const ConfigurationItemSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  business_process_id: z.string().uuid(),
  title: z.string().min(1),
  config_type_id: z.string().uuid().nullable(),
  configuration_object: z.string().nullable(),
  product_id: z.string().uuid().nullable(),
  notes: z.string().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ConfigurationItem = z.infer<typeof ConfigurationItemSchema>;
export const ConfigurationItemCreateSchema = ConfigurationItemSchema.omit({
  id: true,
  external_id: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
});
export const ConfigurationItemUpdateSchema =
  ConfigurationItemCreateSchema.partial();

// --- Delivery Readiness Checkpoint ---
export const DeliveryReadinessCheckpointSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  business_process_id: z.string().uuid(),
  title: z.string().min(1),
  checkpoint_question: z.string().nullable(),
  remediation_hint: z.string().nullable(),
  product_scope: z.string().nullable(),
  area: z.string().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type DeliveryReadinessCheckpoint = z.infer<
  typeof DeliveryReadinessCheckpointSchema
>;
export const DeliveryReadinessCheckpointCreateSchema =
  DeliveryReadinessCheckpointSchema.omit({
    id: true,
    deleted_at: true,
    created_at: true,
    updated_at: true,
  });
export const DeliveryReadinessCheckpointUpdateSchema =
  DeliveryReadinessCheckpointCreateSchema.partial();

// --- Screens & Objects ---
export const ScreenObjectSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  business_process_id: z.string().uuid(),
  screen_name: z.string().min(1),
  product_id: z.string().uuid().nullable(),
  primary_user_actions: z.array(z.string()),
  key_objects_displayed: z.array(z.string()),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ScreenObject = z.infer<typeof ScreenObjectSchema>;
export const ScreenObjectCreateSchema = ScreenObjectSchema.omit({
  id: true,
  external_id: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
});
export const ScreenObjectUpdateSchema = ScreenObjectCreateSchema.partial();

// --- Integration Point ---
export const IntegrationPointSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  business_process_id: z.string().uuid(),
  title: z.string().min(1),
  source_system: z.string().nullable(),
  target_system: z.string().nullable(),
  direction: z
    .enum(["inbound", "outbound", "bidirectional"])
    .nullable(),
  method: z.string().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type IntegrationPoint = z.infer<typeof IntegrationPointSchema>;
export const IntegrationPointCreateSchema = IntegrationPointSchema.omit({
  id: true,
  external_id: true,
  deleted_at: true,
  created_at: true,
  updated_at: true,
});
export const IntegrationPointUpdateSchema =
  IntegrationPointCreateSchema.partial();
