import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { replayResolved } from "../../app/replay.ts";
import { comparisonIdSchema, comparisonSchema, type ApiError, type Attempt, type Comparison, type Selection } from "../domain/comparison.ts";
import { readCatalog, version, type ResolvedCatalog, type SavedProfile, type SavedScenario } from "../infra/comparison-catalog.ts";

type Snapshot = { scenario: SavedScenario; baseline: SavedProfile; candidate: SavedProfile; perProfile: number; runner: ResolvedCatalog["runner"] };
type RecordOnDisk = Pick<Comparison, "id" | "createdAt" | "rerunOf" | "status" | "attempts" | "active"> & { snapshot: Snapshot };
const nextStep = (index: number) => ({ role: index % 2 === 0 ? "baseline" as const : "candidate" as const, round: Math.floor(index / 2) + 1 });

export class ComparisonError extends Error {
  readonly status: number;
  readonly changes?: ApiError["changes"];
  constructor(status: number, message: string, changes?: ApiError["changes"]) {
    super(message);
    this.status = status;
    this.changes = changes;
  }
}

export function createComparisons(results: string) {
  const folder = join(results, ".replay-comparisons");
  let job: { record: RecordOnDisk; abort: AbortController; done?: Promise<void> } | undefined;
  let closing = false;

  function project(record: RecordOnDisk): Comparison {
    const { snapshot, ...fields } = record;
    const live = job?.record.id === record.id;
    const status = live || (fields.status !== "running" && fields.status !== "cancelling") ? fields.status : "interrupted";
    return comparisonSchema.parse({ ...fields, status, active: live ? fields.active : undefined,
      scenario: snapshot.scenario.public, baseline: snapshot.baseline.public, candidate: snapshot.candidate.public, perProfile: snapshot.perProfile,
    });
  }

  async function save(record: RecordOnDisk) {
    const temp = join(folder, `.${record.id}.tmp`);
    try {
      await writeFile(temp, JSON.stringify(record, null, 2) + "\n", { mode: 0o600, flag: "wx" });
      await rename(temp, join(folder, `${record.id}.json`));
    } finally {
      await rm(temp, { force: true });
    }
  }

  async function read(id: string): Promise<RecordOnDisk | undefined> {
    if (!comparisonIdSchema.safeParse(id).success) return;
    if (job?.record.id === id) return job.record;
    try {
      const handle = await open(join(folder, `${id}.json`), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 2_000_000) return;
        const record = JSON.parse(await handle.readFile("utf8")) as RecordOnDisk;
        if (record.id !== id) return;
        project(record);
        return record;
      } finally { await handle.close(); }
    } catch { return; }
  }

  async function loadCatalog() {
    try { return await readCatalog(results); }
    catch { throw new ComparisonError(503, "A saved input could not be read. Check the local comparison catalog and its dependencies."); }
  }

  async function resolveSelection(selection: Selection, previous?: Snapshot): Promise<Snapshot> {
    let catalog: ResolvedCatalog;
    try { catalog = await loadCatalog(); }
    catch (error) {
      if (!previous) throw error;
      throw new ComparisonError(409, "Saved inputs are unavailable. No attempts started.", [{ role: "scenario", detail: "The catalog or a required dependency is missing or unreadable." }]);
    }
    const scenario = catalog.scenarios.find(item => item.public.id === selection.scenario.id);
    const baseline = catalog.profiles.find(item => item.public.id === selection.baseline.id);
    const candidate = catalog.profiles.find(item => item.public.id === selection.candidate.id);
    const changes: NonNullable<ApiError["changes"]> = [];
    for (const [role, item] of [["scenario", scenario], ["baseline", baseline], ["candidate", candidate]] as const) {
      if (!item) changes.push({ role, detail: "No longer available in the saved catalog." });
      else if (item.public.revision !== selection[role].revision) {
        const before = previous?.[role].public;
        const newSettings = "settings" in item.public ? item.public.settings : undefined;
        const previousSettings = before && "settings" in before ? before.settings : undefined;
        const diffs = newSettings && previousSettings ? [...new Set([...Object.keys(previousSettings), ...Object.keys(newSettings)])].flatMap(key => {
          const old = previousSettings[key];
          const current = newSettings[key];
          return old === current ? [] : [`${key}: ${old ?? "not set"} → ${current ?? "not set"}`];
        }) : [];
        const what = role === "scenario" ? "Scenario settings, fixture files, or replay runner" : "Profile settings, command, or runtime dependencies";
        changes.push({ role, detail: diffs.length ? diffs.join("; ") : `${what} changed (${selection[role].revision.slice(0, 8)} → ${item.public.revision.slice(0, 8)}).` });
      }
    }
    if (changes.length || !scenario || !baseline || !candidate) throw new ComparisonError(409, "Saved inputs changed. No attempts started.", changes);
    return { scenario, baseline, candidate, perProfile: selection.perProfile, runner: catalog.runner };
  }

  function attempt(step: ReturnType<typeof nextStep>, outcome: Attempt["outcome"], detail: string): Attempt {
    return { ...step, outcome, detail, elapsedMs: null, estimatedCostUsd: null, totalPromptTokens: null };
  }

  async function execute(record: RecordOnDisk, signal: AbortSignal) {
    const snapshot = record.snapshot;
    const count = snapshot.perProfile * 2;
    for (let index = 0; index < count; index++) {
      const step = nextStep(index);
      record.active = step;
      const profile = snapshot[step.role];
      try {
        const inputs = new Map([...snapshot.runner, ...snapshot.scenario.inputs, ...profile.inputs].map(input => [input.path, input.version]));
        const current = await Promise.all([...inputs].map(async ([path, expected]) => await version(path) === expected));
        signal.throwIfAborted();
        if (current.includes(false)) throw new Error("Saved inputs changed during this comparison");
      } catch {
        record.attempts.push(signal.aborted ? attempt(step, "cancelled", "Attempt cancelled") : attempt(step, "runner_error", "A saved input changed or became unavailable. Remaining attempts were not started."));
        record.status = signal.aborted ? "cancelled" : "error";
        break;
      }
      let outcome: Attempt;
      try {
        const run = await replayResolved({ scenario: snapshot.scenario.config, profile: profile.config, fixtureDir: results, profileDir: results }, results, { signal, env: profile.env });
        const failed = run.checks.find(check => check.outcome === "failed");
        const errored = run.checks.find(check => check.outcome === "error" || check.outcome === "timeout");
        const verdict = run.outcome === "passed" ? attempt(step, "passed", "All task checks passed")
          : errored ? attempt(step, "grader_error", `Check ${errored.id} ${errored.outcome === "timeout" ? "timed out" : "could not complete"}`)
          : run.outcome === "checks_failed" && failed ? attempt(step, "task_failed", `Check ${failed.id} failed`)
          : attempt(step, "runner_error", run.outcome === "agent_timeout" ? "Agent timed out" : "Runner or agent did not complete");
        outcome = { ...verdict, runId: basename(run.artifactDir), elapsedMs: run.agent?.elapsedMs ?? null,
          estimatedCostUsd: run.usage?.estimatedCostUsd ?? null, totalPromptTokens: run.usage?.totalPromptTokens ?? null,
        };
      } catch { outcome = attempt(step, "runner_error", "Could not start the replay attempt"); }
      record.attempts.push(signal.aborted ? { ...outcome, outcome: "cancelled", detail: "Attempt cancelled" } : outcome);
      if (signal.aborted) { record.status = "cancelled"; break; }
      record.active = index + 1 < count ? nextStep(index + 1) : undefined;
      if (record.active) await save(record);
    }
    if (record.status === "running" || record.status === "cancelling") record.status = signal.aborted ? "cancelled" : "complete";
    record.active = undefined;
    await save(record);
  }

  async function start(snapshot: Snapshot, rerunOf?: string) {
    if (job || closing) throw new ComparisonError(409, "A comparison is already running or the dashboard is shutting down.");
    const record: RecordOnDisk = {
      id: randomUUID(), createdAt: new Date().toISOString(), status: "running", active: nextStep(0), snapshot, attempts: [], rerunOf,
    };
    const current = { record, abort: new AbortController(), done: undefined as Promise<void> | undefined };
    job = current;
    const ready = mkdir(folder, { recursive: true, mode: 0o700 }).then(() => save(record));
    current.done = ready.then(() => execute(record, current.abort.signal)).catch(() => {
      // A failed write leaves the last durable checkpoint visible as interrupted.
    }).finally(() => { if (job === current) job = undefined; });
    try { await ready; }
    catch { throw new ComparisonError(503, "Couldn’t save the resolved configuration. No attempts started."); }
    return project(record);
  }

  return {
    async catalog() {
      const catalog = await loadCatalog();
      return { scenarios: catalog.scenarios.map(item => item.public), profiles: catalog.profiles.map(item => item.public) };
    },
    async list() {
      const names = await readdir(folder).catch(error => {
        if (error.code === "ENOENT") return [] as string[];
        throw error;
      });
      const ids = new Set(names.filter(name => name.endsWith(".json")).map(name => name.slice(0, -5)));
      if (job) ids.add(job.record.id);
      const records: Comparison[] = [];
      for (const id of ids) {
        const record = await read(id);
        if (record) records.push(project(record));
      }
      return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
    },
    async get(id: string) {
      const record = await read(id);
      if (!record) throw new ComparisonError(404, "Comparison not found.");
      return project(record);
    },
    async launch(selection: Selection) { return start(await resolveSelection(selection)); },
    async rerun(id: string) {
      const record = await read(id);
      if (!record) throw new ComparisonError(404, "Comparison not found.");
      const { snapshot } = record;
      const { public: scenario } = snapshot.scenario;
      const { public: baseline } = snapshot.baseline;
      const { public: candidate } = snapshot.candidate;
      return start(await resolveSelection({ scenario, baseline, candidate, perProfile: snapshot.perProfile }, snapshot), id);
    },
    cancel(id: string) {
      if (!job || job.record.id !== id || !["running", "cancelling"].includes(job.record.status)) throw new ComparisonError(409, "This comparison is not running.");
      job.record.status = "cancelling";
      job.abort.abort();
      return project(job.record);
    },
    async shutdown() {
      closing = true;
      job?.abort.abort();
      await job?.done;
    },
  };
}
