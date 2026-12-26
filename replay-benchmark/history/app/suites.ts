import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { prepareSuiteRun, resolveSuite } from "../../app/suite.ts";
import { suiteIdSchema, suiteReportSchema, suiteSummarySchema } from "../domain/suite.ts";
import { ComparisonError } from "./comparisons.ts";

const reportFields = suiteReportSchema.pick({ id: true, startedAt: true, status: true, schedule: true, rows: true, qualityDeltaPoints: true });
const storedReport = reportFields.extend({ snapshot: z.object({
  baseline: z.object({ public: suiteReportSchema.shape.baseline }),
  candidate: z.object({ public: suiteReportSchema.shape.candidate }),
  scenarios: z.array(z.object({ public: suiteReportSchema.shape.scenarios.element })),
  perProfile: suiteReportSchema.shape.perProfile,
}) });

type Job = { id?: string; abort: AbortController; done?: Promise<void> };

export function createSuites(results: string, file = join(results, "replay-pilot-suite.json"), scenarioBusy: () => boolean) {
  const folder = join(results, ".replay-suites");
  let job: Job | undefined;
  let closing = false;

  function project(raw: unknown) {
    const { snapshot, status, ...report } = storedReport.parse(raw);
    const attempts = report.rows.flatMap(row => row.attempts);
    const displayedStatus = status !== "running" ? status
      : job?.id !== report.id ? "interrupted" : job.abort.signal.aborted ? "cancelling" : "running";
    return {
      ...report, status: displayedStatus, finished: attempts.filter(attempt => attempt.outcome !== "cancelled").length,
      total: report.schedule.length, graderErrors: attempts.filter(attempt => attempt.outcome === "grader_error").length,
      baseline: snapshot.baseline.public, candidate: snapshot.candidate.public,
      scenarios: snapshot.scenarios.map(scenario => scenario.public), perProfile: snapshot.perProfile,
    };
  }

  async function loadPlan() {
    try { await lstat(file); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    return resolveSuite(file, results);
  }

  async function read(id: string) {
    if (!suiteIdSchema.safeParse(id).success) return;
    try {
      const directory = join(folder, id);
      if (!(await lstat(folder)).isDirectory() || !(await lstat(directory)).isDirectory()) return;
      const handle = await open(join(directory, "suite.json"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 8_000_000) return;
        const report = project(JSON.parse(await handle.readFile("utf8")));
        if (report.id === id) return report;
      } finally { await handle.close(); }
    } catch { return; }
  }

  async function get(id: string) {
    const report = await read(id);
    if (!report) throw new ComparisonError(404, "Suite run not found.");
    return report;
  }

  return {
    busy: () => job !== undefined,
    async plan() { return { plan: (await loadPlan())?.plan ?? null }; },
    async list() {
      if (!(await lstat(folder).catch(error => {
        if (error.code === "ENOENT") return null;
        throw error;
      }))?.isDirectory()) return [];
      const entries = await readdir(folder, { withFileTypes: true });
      const summaries = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const report = await read(entry.name);
        if (report) summaries.push(suiteSummarySchema.parse(report));
      }
      return summaries.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 50);
    },
    get,
    async launch(revision: string) {
      const resolved = await loadPlan().catch(() => null);
      if (!resolved || resolved.plan.revision !== revision) throw new ComparisonError(409, "The saved suite changed or isn’t available. Review the current plan; no attempts started.");
      if (job || scenarioBusy() || closing) throw new ComparisonError(409, "A scenario or suite is already running, or the dashboard is shutting down.");
      const current: Job = { abort: new AbortController() };
      job = current;
      const ready = prepareSuiteRun(resolved, results).then(run => {
        current.id = run.initial.id;
        return run;
      });
      current.done = ready.then(run => run.execute(current.abort.signal)).then(() => {}).catch(() => {
        // If a write fails, the last durable checkpoint is shown as interrupted.
      }).finally(() => { if (job === current) job = undefined; });
      return project((await ready).initial);
    },
    async cancel(id: string) {
      const report = await get(id);
      if (job?.id !== id || !["running", "cancelling"].includes(report.status)) throw new ComparisonError(409, "This suite is not running.");
      job.abort.abort();
      return { ...report, status: "cancelling" as const };
    },
    async shutdown() {
      closing = true;
      job?.abort.abort();
      await job?.done;
    },
  };
}
