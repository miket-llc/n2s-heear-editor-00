import { z } from "zod";

export const ContentVariantSchema = z.object({
  id: z.string().uuid(),
  entity_type: z.string().min(1),
  entity_id: z.string().uuid(),
  region_code: z.string().min(1),
  locale_code: z.string().min(1),
  field_name: z.string().min(1),
  value: z.string(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export type ContentVariant = z.infer<typeof ContentVariantSchema>;

export const ContentVariantCreateSchema = ContentVariantSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
});

export const ContentVariantUpdateSchema = ContentVariantCreateSchema.partial().required({
  entity_type: true,
  entity_id: true,
  region_code: true,
  field_name: true,
});
