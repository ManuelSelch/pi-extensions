import { z } from "zod";
import { keySchema, perProfileSchema, publicProfileSchema, publicScenarioSchema } from "./comparison.ts";

export const suiteIdSchema = z.string().regex(/^suite-[a-zA-Z0-9]{6}$/);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const suiteLaunchSchema = z.strictObject({ revision });
const role = z.enum(["baseline", "candidate"]);
const count = z.number().int().nonnegative();
const step = z.object({ scenario: keySchema, role, round: z.number().int().positive() });
const inputs = z.object({
  baseline: publicProfileSchema, candidate: publicProfileSchema, scenarios: z.array(publicScenarioSchema), perProfile: perProfileSchema,
});
const status = z.enum(["running", "cancelling", "complete", "cancelled", "error", "interrupted"]);
export const suitePlanSchema = inputs.extend({ revision, attempts: count, schedule: z.array(step) });
export const suiteSetupSchema = z.object({ plan: suitePlanSchema.nullable() });
const attempt = step.omit({ scenario: true }).extend({
  outcome: z.enum(["passed", "agent_failed", "agent_timeout", "checks_failed", "grader_error", "runner_error", "cancelled"]),
  runId: z.string(), checks: z.array(z.object({ id: z.string(), outcome: z.string() })),
  elapsedMs: z.number().nullable(), estimatedCostUsd: z.number().nullable(),
});
const profileScore = z.object({ role, passed: count, scored: count, wallSamples: count, costSamples: count,
  medianAgentMs: z.number().nullable(), costPerPassUsd: z.number().nullable(),
});
export const suiteSummarySchema = z.object({
  id: suiteIdSchema, startedAt: z.iso.datetime(), status, finished: count, total: count, graderErrors: count,
  baseline: publicProfileSchema, candidate: publicProfileSchema, qualityDeltaPoints: z.number().nullable(), comparisonKey: revision.nullable(),
});
export const suiteListSchema = z.array(suiteSummarySchema);
export const suiteRowSchema = z.object({
  id: keySchema, revision, attempts: z.array(attempt), profiles: z.array(profileScore), qualityDeltaPoints: z.number().nullable(),
});
const promptMetric = z.object({ median: z.number().nullable(), samples: count });
export const suiteReportSchema = suiteSummarySchema.extend({
  scenarios: inputs.shape.scenarios, perProfile: perProfileSchema, schedule: z.array(step),
  rows: z.array(suiteRowSchema.extend({ promptTokens: z.object({ baseline: promptMetric, candidate: promptMetric }) })),
});
export type SuitePlan = z.infer<typeof suitePlanSchema>;
export type SuiteSummary = z.infer<typeof suiteSummarySchema>;
export type SuiteReport = z.infer<typeof suiteReportSchema>;
