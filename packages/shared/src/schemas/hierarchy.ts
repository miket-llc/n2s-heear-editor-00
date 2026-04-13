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
export const ValueStreamCreateSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullish(),
  mission_statement: z.string().nullish(),
  icon: z.string().nullish(),
  color: z.string().nullish(),
  display_order: z.number().int().optional(),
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
export const BusinessCapabilityCreateSchema = z.object({
  value_stream_id: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().nullish(),
  methodology_stage: z.string().nullish(),
  display_order: z.number().int().optional(),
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
export const OperationalCapabilityCreateSchema = z.object({
  business_capability_id: z.string().uuid(),
  parent_oc_id: z.string().uuid().nullish(),
  title: z.string().min(1),
  description: z.string().nullish(),
  heear_v2_name: z.string().nullish(),
  product_team_name: z.string().nullish(),
  educause_name: z.string().nullish(),
  quality_score: z.number().int().min(0).max(100).nullish(),
  sme_review_status: z
    .enum(["pending", "in_review", "approved", "rejected"])
    .nullish(),
  cpto_crosswalk: z.string().nullish(),
  display_order: z.number().int().optional(),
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
export const BusinessProcessCreateSchema = z.object({
  operational_capability_id: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().nullish(),
  notes: z.string().nullish(),
  workflow_steps: z.string().nullish(),
  screens_objects_summary: z.string().nullish(),
  group_label: z.string().nullish(),
  bpmn_source: z.string().nullish(),
  banner_form_codes: z.string().nullish(),
  colleague_form_codes: z.string().nullish(),
  bpmn_status_id: z.string().uuid().nullish(),
  display_order: z.number().int().optional(),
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
  notes: z.string().nullable(),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ConfigurationItem = z.infer<typeof ConfigurationItemSchema>;
export const ConfigurationItemCreateSchema = z.object({
  business_process_id: z.string().uuid(),
  title: z.string().min(1),
  config_type_id: z.string().uuid().nullish(),
  configuration_object: z.string().nullish(),
  notes: z.string().nullish(),
  display_order: z.number().int().optional(),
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
export const DeliveryReadinessCheckpointCreateSchema = z.object({
  business_process_id: z.string().uuid(),
  title: z.string().min(1),
  checkpoint_question: z.string().nullish(),
  remediation_hint: z.string().nullish(),
  product_scope: z.string().nullish(),
  area: z.string().nullish(),
  display_order: z.number().int().optional(),
});
export const DeliveryReadinessCheckpointUpdateSchema =
  DeliveryReadinessCheckpointCreateSchema.partial();

// --- Screens & Objects ---
export const ScreenObjectSchema = z.object({
  id: z.string().uuid(),
  external_id: z.string().nullable(),
  business_process_id: z.string().uuid(),
  screen_name: z.string().min(1),
  primary_user_actions: z.array(z.string()),
  key_objects_displayed: z.array(z.string()),
  display_order: z.number().int(),
  deleted_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type ScreenObject = z.infer<typeof ScreenObjectSchema>;
export const ScreenObjectCreateSchema = z.object({
  business_process_id: z.string().uuid(),
  screen_name: z.string().min(1),
  primary_user_actions: z.array(z.string()).optional(),
  key_objects_displayed: z.array(z.string()).optional(),
  display_order: z.number().int().optional(),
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
export const IntegrationPointCreateSchema = z.object({
  business_process_id: z.string().uuid(),
  title: z.string().min(1),
  source_system: z.string().nullish(),
  target_system: z.string().nullish(),
  direction: z.enum(["inbound", "outbound", "bidirectional"]).nullish(),
  method: z.string().nullish(),
  display_order: z.number().int().optional(),
});
export const IntegrationPointUpdateSchema =
  IntegrationPointCreateSchema.partial();
