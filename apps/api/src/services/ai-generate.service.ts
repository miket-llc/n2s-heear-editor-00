import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { config } from "../config.js";
import {
  getBpContext,
  insertGeneratedCis,
  insertGeneratedDrcs,
  type InsertedCi,
  type InsertedDrc,
} from "../repositories/ai-generate.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

// ---- Types ----

interface GenerateParams {
  bpId: string;
  ciCount: number;
  drcCount: number;
  userId: string;
}

export interface GenerateResult {
  generated: {
    configuration_items: InsertedCi[];
    delivery_readiness_checkpoints: InsertedDrc[];
  };
  token_usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

// ---- Anthropic client (lazy singleton) ----

let _client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
  }
  return _client;
}

// ---- Feature gate ----

export function isAiEnabled(): boolean {
  return !!config.ANTHROPIC_API_KEY;
}

// ---- AI response validation ----

const AiResponseSchema = z.object({
  configuration_items: z.array(
    z.object({
      title: z.string().min(1),
      configuration_object: z.string().nullable().default(null),
      notes: z.string().nullable().default(null),
    }),
  ),
  delivery_readiness_checkpoints: z.array(
    z.object({
      title: z.string().min(1),
      checkpoint_question: z.string().nullable().default(null),
      remediation_hint: z.string().nullable().default(null),
      product_scope: z.string().nullable().default(null),
      area: z.string().nullable().default(null),
    }),
  ),
});

// ---- System prompt ----

const SYSTEM_PROMPT = `You are a higher-education ERP implementation expert generating content for the HEEAR 3.0 Unified Capability Model. You generate Configuration Items (CIs) and Delivery Readiness Checkpoints (DRCs) for Business Processes within the Ellucian Banner/Colleague ERP ecosystem.

## What is a Configuration Item (CI)?
A CI is a specific system setting, parameter, or data element that must be configured during an ERP implementation. Each CI has:
- **title**: A concise name (e.g., "Chart of Accounts Structure", "Fee Assessment Rules")
- **configuration_object**: The specific system object, table, form, or setting involved (e.g., "FTVACCT", "TSADETC", "Validation Code Table STVCLAS")
- **notes**: Implementation guidance — what decisions must be made, common pitfalls, dependencies, sequencing considerations

## What is a Delivery Readiness Checkpoint (DRC)?
A DRC is a verification question that confirms a process is correctly configured before go-live. Each DRC has:
- **title**: A short label for the checkpoint
- **checkpoint_question**: A specific yes/no question (e.g., "Has the chart of accounts been validated against the institution's organizational hierarchy?")
- **remediation_hint**: What to do if the answer is "no" — specific corrective action steps

## Quality Rules
1. CIs must be specific and actionable — not vague categories. "Configure fee assessment rules for tuition by student level" is good. "Set up fees" is too vague.
2. DRC questions must be answerable with yes/no. "Is the process ready?" is too vague. "Has the cashiering session close procedure been tested with at least 3 transaction types?" is specific.
3. Do NOT duplicate existing CIs or DRCs listed in the context.
4. Every CI should map to a real system configuration decision. Reference specific forms, tables, or settings where possible.
5. Remediation hints should be actionable — tell the implementer exactly what to check or fix.
6. Use Ellucian Banner/Colleague terminology where applicable.

## Response Format
Respond with ONLY a JSON object. No markdown fencing, no commentary, no explanation — just the JSON:
{
  "configuration_items": [
    { "title": "...", "configuration_object": "...", "notes": "..." }
  ],
  "delivery_readiness_checkpoints": [
    { "title": "...", "checkpoint_question": "...", "remediation_hint": "...", "product_scope": "...", "area": "..." }
  ]
}`;

// ---- Prompt builder ----

function buildUserPrompt(params: {
  ciCount: number;
  drcCount: number;
  vsTitle: string;
  bcTitle: string;
  ocTitle: string;
  ocDescription: string | null;
  heearV2Name: string | null;
  productTeamName: string | null;
  bpTitle: string;
  bpDescription: string | null;
  bpNotes: string | null;
  bpWorkflowSteps: string | null;
  existingCis: Array<{ title: string; configuration_object: string | null }>;
  existingDrcs: Array<{ title: string; checkpoint_question: string | null }>;
}): string {
  const lines: string[] = [];
  lines.push(
    `Generate ${String(params.ciCount)} Configuration Items and ${String(params.drcCount)} Delivery Readiness Checkpoints for the following Business Process.`,
  );

  lines.push("");
  lines.push("## Hierarchy Context");
  lines.push(`- Value Stream: ${params.vsTitle}`);
  lines.push(`- Business Capability: ${params.bcTitle}`);
  lines.push(`- Operational Capability: ${params.ocTitle}`);
  if (params.ocDescription) {
    lines.push(`  Description: ${params.ocDescription}`);
  }
  if (params.heearV2Name) {
    lines.push(`  HEEAR 2.0 Name: ${params.heearV2Name}`);
  }
  if (params.productTeamName) {
    lines.push(`  Product Team: ${params.productTeamName}`);
  }

  lines.push("");
  lines.push("## Business Process");
  lines.push(`- Title: ${params.bpTitle}`);
  if (params.bpDescription) {
    lines.push(`- Description: ${params.bpDescription}`);
  }
  if (params.bpNotes) {
    lines.push(`- Notes: ${params.bpNotes}`);
  }
  if (params.bpWorkflowSteps) {
    lines.push(`- Workflow Steps: ${params.bpWorkflowSteps}`);
  }

  lines.push("");
  lines.push("## Existing Configuration Items (DO NOT DUPLICATE)");
  if (params.existingCis.length > 0) {
    for (const ci of params.existingCis) {
      const suffix = ci.configuration_object
        ? ` (${ci.configuration_object})`
        : "";
      lines.push(`- ${ci.title}${suffix}`);
    }
  } else {
    lines.push("None yet.");
  }

  lines.push("");
  lines.push("## Existing Delivery Readiness Checkpoints (DO NOT DUPLICATE)");
  if (params.existingDrcs.length > 0) {
    for (const drc of params.existingDrcs) {
      const suffix = drc.checkpoint_question
        ? `: ${drc.checkpoint_question}`
        : "";
      lines.push(`- ${drc.title}${suffix}`);
    }
  } else {
    lines.push("None yet.");
  }

  return lines.join("\n");
}

// ---- JSON extraction ----

function extractJson(text: string): unknown {
  // Try direct parse first
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Try to find JSON block within markdown fencing
    const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1]) as unknown;
    }
    // Try to find the first { ... } block
    const braceStart = text.indexOf("{");
    const braceEnd = text.lastIndexOf("}");
    if (braceStart !== -1 && braceEnd > braceStart) {
      return JSON.parse(text.slice(braceStart, braceEnd + 1)) as unknown;
    }
    throw new Error("No JSON found in AI response");
  }
}

// ---- Main generation function ----

export async function generateForBp(
  params: GenerateParams,
): Promise<GenerateResult> {
  if (!isAiEnabled()) {
    const err = new Error("AI generation is not configured");
    (err as Error & { statusCode: number }).statusCode = 503;
    throw err;
  }

  // 1. Gather context
  const ctx = await getBpContext(params.bpId);
  if (!ctx) {
    const err = new Error("Business Process not found");
    (err as Error & { statusCode: number }).statusCode = 404;
    throw err;
  }

  // 2. Build prompts
  const userPrompt = buildUserPrompt({
    ciCount: params.ciCount,
    drcCount: params.drcCount,
    vsTitle: ctx.lineage.vs_title,
    bcTitle: ctx.lineage.bc_title,
    ocTitle: ctx.lineage.oc_title,
    ocDescription: ctx.lineage.oc_description,
    heearV2Name: ctx.lineage.heear_v2_name,
    productTeamName: ctx.lineage.product_team_name,
    bpTitle: ctx.bp.title,
    bpDescription: ctx.bp.description,
    bpNotes: ctx.bp.notes,
    bpWorkflowSteps: ctx.bp.workflow_steps,
    existingCis: ctx.existing_cis,
    existingDrcs: ctx.existing_drcs,
  });

  // 3. Call Anthropic API
  const client = getClient();
  const response = await client.messages.create({
    model: config.ANTHROPIC_MODEL,
    max_tokens: 4000,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
  });

  // 4. Extract and validate JSON response
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    const err = new Error("AI returned no text content");
    (err as Error & { statusCode: number }).statusCode = 422;
    throw err;
  }

  let parsed: z.infer<typeof AiResponseSchema>;
  try {
    const raw = extractJson(textBlock.text);
    const result = AiResponseSchema.safeParse(raw);
    if (!result.success) {
      const err = new Error(
        `AI response failed validation: ${result.error.message}`,
      );
      (err as Error & { statusCode: number }).statusCode = 422;
      throw err;
    }
    parsed = result.data;
  } catch (e) {
    if ((e as Error & { statusCode?: number }).statusCode === 422) throw e;
    const err = new Error(
      `Failed to parse AI response as JSON: ${(e as Error).message}`,
    );
    (err as Error & { statusCode: number }).statusCode = 422;
    throw err;
  }

  // 5. Insert generated entities
  const ciStartOrder = ctx.max_ci_display_order + 1;
  const drcStartOrder = ctx.max_drc_display_order + 1;

  const insertedCis = await insertGeneratedCis(
    parsed.configuration_items.map((ci, i) => ({
      businessProcessId: params.bpId,
      title: ci.title,
      configurationObject: ci.configuration_object,
      notes: ci.notes,
      displayOrder: ciStartOrder + i,
    })),
  );

  const insertedDrcs = await insertGeneratedDrcs(
    parsed.delivery_readiness_checkpoints.map((drc, i) => ({
      businessProcessId: params.bpId,
      title: drc.title,
      checkpointQuestion: drc.checkpoint_question,
      remediationHint: drc.remediation_hint,
      productScope: drc.product_scope,
      area: drc.area,
      displayOrder: drcStartOrder + i,
    })),
  );

  // 6. Write audit log
  await writeAuditLog({
    userId: params.userId,
    entityType: "ai_generation",
    entityId: params.bpId,
    operation: "INSERT",
    oldValues: null,
    newValues: {
      ci_ids: insertedCis.map((c) => c.id),
      drc_ids: insertedDrcs.map((d) => d.id),
      ci_count: insertedCis.length,
      drc_count: insertedDrcs.length,
      model: config.ANTHROPIC_MODEL,
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    },
  });

  return {
    generated: {
      configuration_items: insertedCis,
      delivery_readiness_checkpoints: insertedDrcs,
    },
    token_usage: {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    },
  };
}
