import { z } from "zod";

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const duration = z.number().positive().max(86_400);
const command = z.tuple([z.string().min(1)]).rest(z.string());

export const scenarioSchema = z.strictObject({
  id,
  repository: z.string().min(1),
  start: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/, "Use a full commit hash"),
  seedSession: z.string().min(1).optional(),
  prompt: z.string().min(1),
  followUps: z.array(z.string().min(1)).min(1).optional(),
  timeoutSeconds: duration,
  checks: z.array(z.strictObject({ id, command, timeoutSeconds: duration, failureExitCode: z.number().int().min(1).max(125).optional() })).min(1)
    .refine(checks => new Set(checks.map(check => check.id)).size === checks.length, "Check IDs must be unique"),
});

export const profileSchema = z.strictObject({ id, command });

export type Scenario = z.infer<typeof scenarioSchema>;
export type Profile = z.infer<typeof profileSchema>;
