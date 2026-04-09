import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { config } from "../config.js";
import {
  getTestCasesByBp,
  insertTestCases,
  updateTestCaseReviewState,
  getNextTestCaseId,
} from "../repositories/test-cases.repository.js";
import { getBpContext } from "../repositories/ai-generate.repository.js";
import { writeAuditLog } from "../repositories/review.repository.js";

// ---- Anthropic client (lazy singleton) ----

let _client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
  }
  return _client;
}

// ---- AI response schema for test cases ----

const TestCaseResponseSchema = z.object({
  test_cases: z.array(
    z.object({
      title: z.string().min(1),
      preconditions: z.string().nullable().default(null),
      steps: z.array(
        z.object({
          step: z.number(),
          action: z.string(),
          expected: z.string(),
        }),
      ),
      expected_result: z.string().nullable().default(null),
      ci_refs: z.array(z.string()).default([]),
      drc_refs: z.array(z.string()).default([]),
      priority: z.enum(["P1", "P2", "P3"]).default("P2"),
      test_type: z.enum(["functional", "regression", "smoke", "integration", "uat"]).default("functional"),
    }),
  ),
});

// ---- System prompt for test case generation ----

const TC_SYSTEM_PROMPT = `You are a higher-education ERP test engineer generating test cases for the HEEAR 3.0 Unified Capability Model. You create comprehensive test cases for Business Processes within the Ellucian Banner/Colleague ERP ecosystem.

## What is a Test Case?
A test case verifies that a Business Process and its Configuration Items are correctly implemented. Each test case has:
- **title**: A concise, descriptive name
- **preconditions**: What must be true before the test starts
- **steps**: Ordered list of actions with expected outcomes
- **expected_result**: The overall expected outcome
- **ci_refs**: Configuration Item external IDs this test validates
- **drc_refs**: DRC external IDs this test covers
- **priority**: P1 (critical), P2 (important), P3 (nice-to-have)
- **test_type**: functional, regression, smoke, integration, or uat

## Quality Rules
1. Steps must be specific and actionable — reference real system screens, forms, and fields.
2. Expected outcomes must be verifiable — not "system works correctly" but "SFAREGS displays tuition charge of $X based on student level and residency."
3. CI references should match existing CI external IDs when available.
4. Each test case should cover a distinct scenario or path.
5. Include both happy-path and error/edge-case scenarios.
6. Use Ellucian Banner/Colleague terminology where applicable.

## Response Format
Respond with ONLY a JSON object:
{
  "test_cases": [
    {
      "title": "...",
      "preconditions": "...",
      "steps": [{ "step": 1, "action": "...", "expected": "..." }],
      "expected_result": "...",
      "ci_refs": ["CI-STU-001-B-001"],
      "drc_refs": ["DRC-STU-001-001"],
      "priority": "P1",
      "test_type": "functional"
    }
  ]
}`;

// ---- JSON extraction ----

function extractJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1]) as unknown;
    }
    const braceStart = text.indexOf("{");
    const braceEnd = text.lastIndexOf("}");
    if (braceStart !== -1 && braceEnd > braceStart) {
      return JSON.parse(text.slice(braceStart, braceEnd + 1)) as unknown;
    }
    throw new Error("No JSON found in AI response");
  }
}

// ---- Fetch test cases ----

export async function fetchTestCases(bpId: string) {
  return getTestCasesByBp(bpId);
}

// ---- Generate test cases via AI ----

export async function generateTestCases(params: {
  bpId: string;
  scope: "full" | "regression" | "smoke";
  includeCiValidation: boolean;
  includeDrcVerification: boolean;
  userId: string;
}) {
  if (!config.ANTHROPIC_API_KEY) {
    const err = new Error("AI generation is not configured");
    (err as Error & { statusCode: number }).statusCode = 503;
    throw err;
  }

  const ctx = await getBpContext(params.bpId);
  if (!ctx) {
    const err = new Error("Business Process not found");
    (err as Error & { statusCode: number }).statusCode = 404;
    throw err;
  }

  // Build user prompt
  const lines: string[] = [];
  lines.push(`Generate ${params.scope === "smoke" ? "3-5" : params.scope === "regression" ? "5-8" : "8-12"} test cases for the following Business Process.`);
  lines.push(`Scope: ${params.scope}`);
  if (params.includeCiValidation) lines.push("Include test cases that validate Configuration Items.");
  if (params.includeDrcVerification) lines.push("Include test cases that verify Delivery Readiness Checkpoints.");

  lines.push("");
  lines.push("## Hierarchy Context");
  lines.push(`- Value Stream: ${ctx.lineage.vs_title}`);
  lines.push(`- Business Capability: ${ctx.lineage.bc_title}`);
  lines.push(`- Operational Capability: ${ctx.lineage.oc_title}`);
  if (ctx.lineage.oc_description) lines.push(`  Description: ${ctx.lineage.oc_description}`);

  lines.push("");
  lines.push("## Business Process");
  lines.push(`- Title: ${ctx.bp.title}`);
  if (ctx.bp.description) lines.push(`- Description: ${ctx.bp.description}`);
  if (ctx.bp.notes) lines.push(`- Notes: ${ctx.bp.notes}`);
  if (ctx.bp.workflow_steps) lines.push(`- Workflow Steps: ${ctx.bp.workflow_steps}`);

  lines.push("");
  lines.push("## Existing Configuration Items");
  if (ctx.existing_cis.length > 0) {
    for (const ci of ctx.existing_cis) {
      lines.push(`- ${ci.title}${ci.configuration_object ? ` (${ci.configuration_object})` : ""}`);
    }
  } else {
    lines.push("None yet.");
  }

  lines.push("");
  lines.push("## Existing DRCs");
  if (ctx.existing_drcs.length > 0) {
    for (const drc of ctx.existing_drcs) {
      lines.push(`- ${drc.title}${drc.checkpoint_question ? `: ${drc.checkpoint_question}` : ""}`);
    }
  } else {
    lines.push("None yet.");
  }

  const userPrompt = lines.join("\n");

  // Call Anthropic API
  const client = getClient();
  const response = await client.messages.create({
    model: config.ANTHROPIC_MODEL,
    max_tokens: 4000,
    system: TC_SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
  });

  // Parse response
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    const err = new Error("AI returned no text content");
    (err as Error & { statusCode: number }).statusCode = 422;
    throw err;
  }

  let parsed: z.infer<typeof TestCaseResponseSchema>;
  try {
    const raw = extractJson(textBlock.text);
    const result = TestCaseResponseSchema.safeParse(raw);
    if (!result.success) {
      const err = new Error(`AI response failed validation: ${result.error.message}`);
      (err as Error & { statusCode: number }).statusCode = 422;
      throw err;
    }
    parsed = result.data;
  } catch (e) {
    if ((e as Error & { statusCode?: number }).statusCode === 422) throw e;
    const err = new Error(`Failed to parse AI response as JSON: ${(e as Error).message}`);
    (err as Error & { statusCode: number }).statusCode = 422;
    throw err;
  }

  // Get next TC ID base
  const baseId = await getNextTestCaseId(params.bpId);
  const baseNum = parseInt(baseId.replace("TC-", ""), 10);

  // Insert test cases
  const inserted = await insertTestCases(
    parsed.test_cases.map((tc, i) => ({
      bpId: params.bpId,
      testCaseId: `TC-${String(baseNum + i).padStart(3, "0")}`,
      title: tc.title,
      preconditions: tc.preconditions,
      steps: tc.steps,
      expectedResult: tc.expected_result,
      ciRefs: tc.ci_refs,
      drcRefs: tc.drc_refs,
      priority: tc.priority,
      testType: tc.test_type,
      source: "ai_generated",
      generatedBy: config.ANTHROPIC_MODEL,
    })),
  );

  // Audit log
  await writeAuditLog({
    userId: params.userId,
    entityType: "test_case_generation",
    entityId: params.bpId,
    operation: "INSERT",
    oldValues: null,
    newValues: {
      test_case_ids: inserted.map((tc) => tc.id),
      count: inserted.length,
      scope: params.scope,
      model: config.ANTHROPIC_MODEL,
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    },
  });

  return {
    test_cases: inserted,
    token_usage: {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    },
  };
}

// ---- Review state update ----

export async function setTestCaseReviewState(
  id: string,
  state: string,
  userId: string,
) {
  return updateTestCaseReviewState(id, state, userId);
}
