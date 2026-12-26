import { lstat, mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";
import { digest, readCatalog, inputsMatch } from "../infra/catalog.ts";
import { replayResolved } from "./replay.ts";

const suiteSchema = z.strictObject({
  catalog: z.string().min(1),
  scenarios: z.array(z.string().min(1)).min(1).max(20).refine(ids => new Set(ids).size === ids.length, "Duplicate suite scenario"),
  baseline: z.string().min(1), candidate: z.string().min(1), perProfile: z.number().int().min(1).max(5),
}).refine(plan => plan.baseline !== plan.candidate, "Choose two distinct profiles");
const roles = ["baseline", "candidate"] as const;
type Role = typeof roles[number];
type Attempt = {
  role: Role; round: number; outcome: string; runId: string;
  checks: Array<{ id: string; outcome: string }>;
  elapsedMs: number | null; estimatedCostUsd: number | null;
};

function summarize(attempts: Attempt[], planned: number) {
  const profiles = roles.map(role => {
    const runs = attempts.filter(attempt => attempt.role === role);
    const passed = runs.filter(attempt => attempt.outcome === "passed").length;
    const scored = runs.filter(attempt => ["passed", "checks_failed", "agent_timeout"].includes(attempt.outcome)).length;
    const times = runs.flatMap(attempt => attempt.elapsedMs ?? []).sort((a, b) => a - b);
    const mid = Math.floor(times.length / 2);
    const costs = runs.flatMap(attempt => attempt.estimatedCostUsd ?? []);
    return { role, passed, scored, wallSamples: times.length, costSamples: costs.length,
      medianAgentMs: times.length ? (times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2 : null,
      costPerPassUsd: passed && costs.length === runs.length ? costs.reduce((total, cost) => total + cost, 0) / passed : null,
    };
  });
  const [base, candidate] = profiles;
  const qualityDeltaPoints = base.scored === planned && candidate.scored === planned
    ? 100 * (candidate.passed - base.passed) / planned : null;
  return { profiles, qualityDeltaPoints };
}

export async function resolveSuite(file: string, results: string) {
  const suite = suiteSchema.parse(JSON.parse(await readFile(file, "utf8")));
  const catalog = await readCatalog(results, resolve(dirname(resolve(file)), suite.catalog));
  const scenarios = suite.scenarios.map(id => {
    const scenario = catalog.scenarios.find(item => item.public.id === id);
    if (!scenario) throw new Error(`Unknown suite scenario: ${id}`);
    return scenario;
  });
  const profile = (role: Role) => {
    const item = catalog.profiles.find(item => item.public.id === suite[role]);
    if (!item) throw new Error(`Unknown suite profile: ${suite[role]}`);
    return item;
  };
  const baseline = profile("baseline");
  const candidate = profile("candidate");
  const snapshot = { baseline, candidate, scenarios, perProfile: suite.perProfile, runner: catalog.runner };
  const schedule = scenarios.flatMap((scenario, index) => Array.from({ length: suite.perProfile }, (_, round) => {
    const order = (index + round) % 2 === 0 ? roles : ["candidate", "baseline"] as const;
    return order.map(role => ({ scenario: scenario.public.id, role, round: round + 1 }));
  }).flat());
  const plan = { baseline: baseline.public, candidate: candidate.public, scenarios: scenarios.map(item => item.public),
    perProfile: suite.perProfile, attempts: schedule.length, schedule };
  return { snapshot, schedule, plan: { ...plan, revision: digest([plan, snapshot.runner]) } };
}

export async function prepareSuiteRun({ snapshot, schedule }: Awaited<ReturnType<typeof resolveSuite>>, results: string) {
  const folder = join(resolve(results), ".replay-suites");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  if (!(await lstat(folder)).isDirectory()) throw new Error("The suite results folder must be a directory");
  const artifactDir = await mkdtemp(join(folder, "suite-"));
  const id = basename(artifactDir);
  const startedAt = new Date().toISOString();
  const rows = new Map(snapshot.scenarios.map(scenario => [scenario.public.id, { scenario, attempts: [] as Attempt[] }]));
  let status: "running" | "complete" | "cancelled" | "error" = "running";
  let error: string | undefined;
  async function save() {
    const summaries = Array.from(rows, ([id, { scenario, attempts }]) => ({ id, revision: scenario.public.revision, attempts,
      ...summarize(attempts, snapshot.perProfile) }));
    const deltas = summaries.flatMap(row => row.qualityDeltaPoints ?? []);
    const report = { id, startedAt, status, error, artifactDir, snapshot, schedule, rows: summaries,
      qualityDeltaPoints: status === "complete" && deltas.length === summaries.length
        ? deltas.reduce((total, delta) => total + delta, 0) / deltas.length : null };
    const pending = join(artifactDir, "suite.tmp");
    await writeFile(pending, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    await rename(pending, join(artifactDir, "suite.json"));
    return report;
  }
  const initial = await save();
  async function execute(signal: AbortSignal) {
    try {
      for (const step of schedule) {
        signal.throwIfAborted();
        const { scenario, attempts } = rows.get(step.scenario)!;
        const profile = snapshot[step.role];
        if (!await inputsMatch([...snapshot.runner, ...scenario.inputs, ...profile.inputs])) throw new Error("A saved suite input changed; remaining attempts were not started");
        signal.throwIfAborted();
        const run = await replayResolved({ scenario: scenario.config, profile: profile.config }, results, { signal });
        attempts.push({ role: step.role, round: step.round, outcome: run.outcome, runId: basename(run.artifactDir),
          checks: run.checks.map(({ id, outcome }) => ({ id, outcome })),
          elapsedMs: run.agent?.elapsedMs ?? null, estimatedCostUsd: run.usage?.estimatedCostUsd ?? null });
        await save();
      }
      status = signal.aborted ? "cancelled" : "complete";
    } catch (failure) {
      status = signal.aborted ? "cancelled" : "error";
      if (!signal.aborted) error = failure instanceof Error ? failure.message : String(failure);
    }
    return save();
  }
  return { initial, execute };
}

export async function runSuite(file: string, results: string, planOnly: boolean) {
  const suite = await resolveSuite(file, results);
  if (planOnly) return suite.plan;
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const run = await prepareSuiteRun(suite, results);
    return { ...(await run.execute(controller.signal)), snapshot: undefined };
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
