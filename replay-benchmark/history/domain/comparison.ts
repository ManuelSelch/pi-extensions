import { z } from "zod";

export const keySchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
export const comparisonIdSchema = z.uuid();
const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const perProfileSchema = z.number().int().min(1).max(5);
const ref = z.strictObject({ id: keySchema, revision });
export const selectionSchema = z.strictObject({
  scenario: ref, baseline: ref, candidate: ref, perProfile: perProfileSchema,
}).refine(value => value.baseline.id !== value.candidate.id);
export const emptyRequestSchema = z.strictObject({});
export const publicScenarioSchema = ref.extend({
  name: z.string(), condition: z.string(), use: z.string(), checks: z.string(), limits: z.string(),
});
export const publicProfileSchema = ref.extend({
  name: z.string(), settings: z.record(z.string(), z.string()), otherInputs: revision,
});
export const catalogSchema = z.object({
  scenarios: z.array(publicScenarioSchema), profiles: z.array(publicProfileSchema),
});
const role = z.enum(["baseline", "candidate"]);
const step = z.object({ role, round: z.number().int().positive() });
const outcome = z.enum(["passed", "task_failed", "runner_error", "grader_error", "cancelled"]);
const attempt = step.extend({
  outcome, runId: z.string().optional(), detail: z.string(),
  elapsedMs: z.number().nullable(), estimatedCostUsd: z.number().nullable(), totalPromptTokens: z.number().nullable(),
});
export const comparisonSchema = z.object({
  id: comparisonIdSchema, createdAt: z.iso.datetime(), rerunOf: comparisonIdSchema.optional(),
  scenario: publicScenarioSchema, baseline: publicProfileSchema, candidate: publicProfileSchema,
  perProfile: perProfileSchema, status: z.enum(["running", "cancelling", "complete", "cancelled", "interrupted", "error"]),
  attempts: z.array(attempt), active: step.optional(),
});
export const comparisonsSchema = z.array(comparisonSchema);
export const apiErrorSchema = z.object({
  error: z.string(),
  changes: z.array(z.object({ role: z.enum(["scenario", "baseline", "candidate"]), detail: z.string() })).optional(),
});
export type Selection = z.infer<typeof selectionSchema>;
export type Catalog = z.infer<typeof catalogSchema>;
export type PublicScenario = z.infer<typeof publicScenarioSchema>;
export type PublicProfile = z.infer<typeof publicProfileSchema>;
export type Comparison = z.infer<typeof comparisonSchema>;
export type Attempt = z.infer<typeof attempt>;
export type ApiError = z.infer<typeof apiErrorSchema>;
