import type { Outcome, Run } from "../../domain/run";

export const outcomes: Record<Outcome, { label: string; tone: string }> = {
  passed: { label: "Passed", tone: "teal" },
  checks_failed: { label: "Checks failed", tone: "orange" },
  agent_failed: { label: "Agent failed", tone: "red" },
  agent_timeout: { label: "Agent timeout", tone: "orange" },
  runner_error: { label: "Runner error", tone: "red" },
};
export const keys = ["elapsedMs", "estimatedCostUsd", "peakPromptTokens", "totalPromptTokens", "averagePromptTokensAfterFirst"] as const;
export type Metric = typeof keys[number];

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const costFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 3, maximumFractionDigits: 4 });
const tokensFormat = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
export const metrics: Record<Metric, { label: string; description?: string; format: (value: number) => string }> = {
  elapsedMs: { label: "Wall time", format: value => {
    if (value < 1000) return `${Math.round(value)}ms`;
    const seconds = Math.round(value / 1000);
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  } },
  estimatedCostUsd: { label: "Est. cost", format: value => costFormat.format(value) },
  peakPromptTokens: { label: "Peak context", format: value => tokensFormat.format(value) },
  totalPromptTokens: {
    label: "Total prompt tokens", description: "Cached and uncached prompt tokens across all requests", format: value => tokensFormat.format(value),
  },
  averagePromptTokensAfterFirst: {
    label: "Avg. prompt after first", description: "Average prompt tokens per request, excluding the first", format: value => tokensFormat.format(value),
  },
};
export const panel = "rounded-xl border border-line bg-white";
export const heading = "text-[15px] font-semibold tracking-tight";
export const format = (metric: Metric, value: number | null) => value === null ? "—" : metrics[metric].format(value);
export const timestamp = (run: Run) => dateFormat.format(new Date(run.recordedAt));
export function median(values: (number | null)[]) {
  const valid = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  const mid = Math.floor(valid.length / 2);
  return valid.length === 0 ? null : valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

const palette = ["#60728b", "#2464d1", "#138277", "#ac622d", "#8e62aa", "#a04760"];
export const seriesColor = (index: number) => palette[index % palette.length];
