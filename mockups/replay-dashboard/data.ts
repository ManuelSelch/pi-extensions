export const profiles = ["Baseline", "Turn meter"] as const;
export type Profile = typeof profiles[number];
export type Status = "Passed" | "Checks failed" | "Agent failed" | "Running" | "Cancelled";
export type Run = {
  id: number;
  day: string;
  time: string;
  scenario: string;
  profile: Profile;
  status: Status;
  seconds?: number;
  cost?: number;
  context?: number;
};
export const scenarios = [
  { value: "ext-1", label: "EXT-1 / Kaneo workflow" },
  { value: "time-5", label: "TIME-5 / Combined report filters" },
];

export const sampleRuns: Run[] = [
  { id: 21, day: "Dec 24", time: "14:02", scenario: "ext-1", profile: "Turn meter", status: "Passed", seconds: 49, cost: 0.123, context: 10800 },
  { id: 20, day: "Dec 24", time: "13:58", scenario: "ext-1", profile: "Baseline", status: "Passed", seconds: 64, cost: 0.174, context: 14200 },
  { id: 19, day: "Dec 24", time: "13:53", scenario: "ext-1", profile: "Turn meter", status: "Passed", seconds: 54, cost: 0.138, context: 11600 },
  { id: 18, day: "Dec 24", time: "13:48", scenario: "ext-1", profile: "Baseline", status: "Checks failed", seconds: 68, cost: 0.159, context: 13100 },
  { id: 17, day: "Dec 24", time: "13:43", scenario: "ext-1", profile: "Turn meter", status: "Passed", seconds: 52, cost: 0.131, context: 11100 },
  { id: 16, day: "Dec 24", time: "13:38", scenario: "ext-1", profile: "Baseline", status: "Passed", seconds: 73, cost: 0.188, context: 14800 },
  { id: 15, day: "Dec 24", time: "13:32", scenario: "ext-1", profile: "Turn meter", status: "Passed", seconds: 59, cost: 0.144, context: 12200 },
  { id: 14, day: "Dec 24", time: "13:26", scenario: "ext-1", profile: "Baseline", status: "Passed", seconds: 69, cost: 0.167, context: 13700 },
  { id: 13, day: "Dec 24", time: "13:20", scenario: "ext-1", profile: "Baseline", status: "Agent failed" },
  { id: 12, day: "Dec 23", time: "16:04", scenario: "time-5", profile: "Baseline", status: "Passed", seconds: 185, cost: 0.386, context: 23200 },
];

export const metrics = {
  seconds: { label: "Wall time", format: (v: number) => v >= 60 ? `${Math.floor(v / 60)}m ${Math.round(v % 60)}s` : `${Math.round(v)}s` },
  cost: { label: "Est. cost", format: (v: number) => `$${v.toFixed(3)}` },
  context: { label: "Peak context", format: (v: number) => `${(v / 1000).toFixed(1)}k` },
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
