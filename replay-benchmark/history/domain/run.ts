import { z } from "zod";

export const outcomeSchema = z.enum(["passed", "checks_failed", "agent_failed", "agent_timeout", "runner_error", "grader_error", "cancelled"]);
export type Outcome = z.infer<typeof outcomeSchema>;

const metric = z.number().finite().nonnegative().nullable();
const check = z.object({ id: z.string().max(64), outcome: z.enum(["passed", "failed", "error", "timeout"]) });
const core = z.object({
  scenario: z.string().min(1).max(64),
  profile: z.string().min(1).max(64),
  recordedAt: z.iso.datetime({ offset: true }),
  outcome: outcomeSchema,
  start: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/).optional(),
  checks: z.array(check),
});

export const reportSchema = core.extend({
  agent: z.object({ elapsedMs: metric }).optional(),
  usage: z.object({
    estimatedCostUsd: metric, peakPromptTokens: metric, turns: metric,
    totalPromptTokens: metric.optional(),
    input: metric.optional(), cacheRead: metric.optional(), cacheWrite: metric.optional(), contextEdits: metric.optional(),
    complete: z.boolean().optional(),
  }).optional(),
});

const publicRun = core.extend({
  id: z.string().min(1).max(255),
  profileName: z.string().min(1).max(300).nullable(),
  elapsedMs: metric,
  estimatedCostUsd: metric,
  peakPromptTokens: metric,
  totalPromptTokens: metric,
  turns: metric,
  input: metric,
  cacheRead: metric,
  cacheWrite: metric,
  contextEdits: metric,
  usageComplete: z.boolean().nullable(),
});
export const historySchema = z.object({ runs: z.array(publicRun), skipped: z.number().int().nonnegative() });
export type History = z.infer<typeof historySchema>;
export type Run = z.infer<typeof publicRun>;
