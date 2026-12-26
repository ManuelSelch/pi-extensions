import type { ZodType } from "zod";
import {
  apiErrorSchema, catalogSchema, comparisonSchema, comparisonsSchema, type ApiError, type Selection,
} from "../../domain/comparison";

export class ComparisonRequestError extends Error {
  readonly changes: ApiError["changes"];
  constructor(error: ApiError) {
    super(error.error);
    this.changes = error.changes;
  }
}

export async function request<T>(path: string, schema: ZodType<T>, payload?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/${path}`, payload === undefined ? { signal } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal,
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(result);
    throw new ComparisonRequestError(error.success ? error.data : { error: "Couldn’t load dashboard data." });
  }
  return schema.parse(result);
}

export const comparisonApi = {
  catalog: (signal?: AbortSignal) => request("comparison-catalog", catalogSchema, undefined, signal),
  list: (signal?: AbortSignal) => request("comparisons", comparisonsSchema, undefined, signal),
  get: (id: string, signal?: AbortSignal) => request(`comparisons/${id}`, comparisonSchema, undefined, signal),
  launch: (selection: Selection) => request("comparisons", comparisonSchema, selection),
  cancel: (id: string) => request(`comparisons/${id}/cancel`, comparisonSchema, {}),
  rerun: (id: string) => request(`comparisons/${id}/rerun`, comparisonSchema, {}),
};
