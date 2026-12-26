export const scenarios = [
  { id: "ext", name: "EXT-1: Opt-in workflow", short: "EXT-1", condition: "Calibration" },
  { id: "asm", name: "ASM-29: Pickup slip", short: "ASM-29", condition: "Single request" },
  { id: "dispatch", name: "Dispatch: Long context", short: "Dispatch", condition: "No warmup" },
] as const;
export type ScenarioId = (typeof scenarios)[number]["id"];
export const roles = ["baseline", "candidate"] as const;
export type Role = (typeof roles)[number];
export const names: Record<Role, string> = { baseline: "Stock Pi", candidate: "Pi with Palimpsest" };
export type Outcome = "passed" | "failed" | "timeout" | "grader";
export type Metric = "time" | "tokens" | "cost";
export type ProfileResult = { outcomes: Outcome[]; time: number | null; cost: number | null; tokens: number | null; measured: number };
export type Row = Record<Role, ProfileResult>;
export type Run = { id: string; date: string; candidate: string; rows: Record<ScenarioId, Row> };

export function profileName(run: Run, role: Role) {
  return role === "candidate" ? run.candidate : names.baseline;
}

const baseline: Record<ScenarioId, ProfileResult> = {
  ext: { outcomes: ["passed", "passed", "passed"], time: 43, cost: 0.091, tokens: 37_200, measured: 3 },
  asm: { outcomes: ["passed", "passed", "passed"], time: 261, cost: 0.486, tokens: 246_000, measured: 3 },
  dispatch: { outcomes: ["passed", "failed", "passed"], time: 176, cost: 1.372, tokens: 421_000, measured: 3 },
};
const normal: Record<ScenarioId, ProfileResult> = {
  ext: { outcomes: ["passed", "passed", "passed"], time: 41, cost: 0.082, tokens: 34_600, measured: 3 },
  asm: { outcomes: ["passed", "passed", "passed"], time: 234, cost: 0.434, tokens: 190_000, measured: 3 },
  dispatch: { outcomes: ["passed", "passed", "passed"], time: 148, cost: 0.928, tokens: 292_000, measured: 3 },
};
function sample(id: string, date: string, candidate: string, overrides: Partial<Record<ScenarioId, Partial<ProfileResult>>> = {}): Run {
  const row = (key: ScenarioId) => ({ baseline: baseline[key], candidate: { ...normal[key], ...overrides[key] } });
  return { id, date, candidate, rows: { ext: row("ext"), asm: row("asm"), dispatch: row("dispatch") } };
}
export const runs: Run[] = [
  sample("s1", "2025-12-17T10:12:00Z", "Palimpsest v1 (early)", { ext: { outcomes: ["passed", "failed", "passed"] }, asm: { outcomes: ["failed", "passed", "passed"] }, dispatch: { outcomes: ["passed", "failed", "failed"] } }),
  sample("s2", "2025-12-18T15:40:00Z", "Palimpsest v1", { asm: { outcomes: ["failed", "passed", "passed"] }, dispatch: { outcomes: ["passed", "failed", "passed"] } }),
  sample("s3", "2025-12-20T11:24:00Z", "Palimpsest v2 (trial)", { asm: { outcomes: ["grader", "passed", "passed"], time: 251, cost: null, tokens: null } }),
  sample("s4", "2025-12-22T13:08:00Z", "Palimpsest v2"),
  sample("s5", "2025-12-24T11:46:00Z", "Palimpsest v3", {
    ext: { outcomes: ["passed", "timeout", "passed"], time: 52, cost: null, tokens: 31_000 },
    asm: { time: 206, tokens: 149_000 }, dispatch: { time: 128, tokens: 179_000 },
  }),
];
export function quality(row: Row, role: Role) {
  const values = row[role].outcomes;
  return { passed: values.filter(value => value === "passed").length, scored: values.filter(value => value !== "grader").length, total: values.length };
}
export function delta(row: Row) {
  const a = quality(row, "baseline"), b = quality(row, "candidate");
  return a.scored === a.total && b.scored === b.total ? 100 * (b.passed / b.scored - a.passed / a.scored) : null;
}
export function runDelta(run: Run) {
  const values = scenarios.map(scenario => delta(run.rows[scenario.id]));
  if (values.some(value => value === null)) return null;
  const mean = values.reduce<number>((sum, value) => sum + (value ?? 0), 0) / values.length;
  return Math.round(mean * 10) / 10;
}
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
export const shortDate = (run: Run) => dateFormat.format(new Date(run.date));
export const runDate = (run: Run) => fullDate.format(new Date(run.date));
export function points(value: number) {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(1).replace(/\.0$/, "")} pp`;
}
export function metricValue(value: number | null, metric: Metric) {
  if (value === null) return "Unavailable";
  if (metric === "cost") return `$${value.toFixed(3)}`;
  if (metric === "tokens") return `${new Intl.NumberFormat("en").format(value)} tokens`;
  return value >= 60 ? `${Math.floor(value / 60)}m ${value % 60}s` : `${value}s`;
}
