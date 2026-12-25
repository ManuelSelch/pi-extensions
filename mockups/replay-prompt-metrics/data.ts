export const profiles = ["Baseline", "Codex pruning"] as const;
export type Run = {
  id: number;
  day: string;
  time: string;
  profile: typeof profiles[number];
  status: "Passed" | "Checks failed" | "Agent failed";
  seconds?: number;
  cost?: number;
  context?: number;
  totalPromptTokens?: number;
  averagePromptTokensAfterFirst?: number;
};

export const sampleRuns: Run[] = [
  { id: 4, day: "Dec 25", time: "11:24", profile: "Codex pruning", status: "Passed", seconds: 62, cost: .58, context: 240_100, totalPromptTokens: 510_000, averagePromptTokensAfterFirst: 20_700 },
  { id: 3, day: "Dec 25", time: "11:15", profile: "Baseline", status: "Passed", seconds: 74, cost: .94, context: 247_500, totalPromptTokens: 4_425_000, averagePromptTokensAfterFirst: 246_300 },
  { id: 2, day: "Dec 25", time: "11:07", profile: "Codex pruning", status: "Passed", seconds: 67, cost: .60, context: 239_800, totalPromptTokens: 530_700, averagePromptTokensAfterFirst: 22_300 },
  { id: 1, day: "Dec 25", time: "10:58", profile: "Baseline", status: "Passed", seconds: 78, cost: .97, context: 247_200, totalPromptTokens: 4_532_100, averagePromptTokensAfterFirst: 244_900 },
];
export const olderRuns = sampleRuns.slice(2).map(run => ({ ...run, averagePromptTokensAfterFirst: undefined }));
const tokens = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

export const metrics = {
  seconds: { label: "Wall time", description: "Wall time by attempt", format: (v: number) => v >= 60 ? `${Math.floor(v / 60)}m ${Math.round(v % 60)}s` : `${Math.round(v)}s` },
  cost: { label: "Est. cost", description: "Estimated cost by attempt", format: (v: number) => `$${v.toFixed(3)}` },
  context: { label: "Peak context", description: "Largest prompt in each attempt", format: (v: number) => tokens.format(v) },
  totalPromptTokens: { label: "Total prompt tokens", description: "Cached and uncached prompt tokens across all requests", format: (v: number) => tokens.format(v) },
  averagePromptTokensAfterFirst: { label: "Avg. prompt after first", description: "Average prompt tokens per request, excluding the first", format: (v: number) => tokens.format(v) },
};
export type Metric = keyof typeof metrics;
export function format(value: number | undefined, metric: Metric) {
  return value === undefined ? "—" : metrics[metric].format(value);
}
export function median(values: (number | undefined)[]) {
  const valid = values.filter((x): x is number => x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(valid.length / 2);
  return valid.length === 0 ? undefined : valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}
