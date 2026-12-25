import type { Run } from "./run.ts";

export type ChartAttempt = { run: Run; number: number };
export type ScenarioChart = { scenario: string; attempts: ChartAttempt[] };

export function buildHistoryView(runs: readonly Run[], requestedScenario: string | null | undefined, requestedProfile: string | null) {
  const scenarios = [...new Set(runs.map(run => run.scenario))];
  const scenario = requestedScenario === null ? null
    : requestedScenario && scenarios.includes(requestedScenario) ? requestedScenario : scenarios[0] ?? null;
  const scoped = scenario === null ? runs : runs.filter(run => run.scenario === scenario);
  const availableProfiles = [...new Set(scoped.map(run => run.profile))].sort();
  const colorProfiles = [...new Set(runs.map(run => run.profile))].sort();
  const profile = requestedProfile && availableProfiles.includes(requestedProfile) ? requestedProfile : null;
  const shown = scoped.filter(run => profile === null || run.profile === profile);
  const groups = new Map<string, ChartAttempt[]>();
  for (const [index, run] of shown.entries()) {
    const group = groups.get(run.scenario) ?? [];
    group.push({ run, number: shown.length - index });
    groups.set(run.scenario, group);
  }
  const charts: ScenarioChart[] = [...groups].map(([scenario, attempts]) => ({ scenario, attempts }));
  return { scenarios, scenario, availableProfiles, colorProfiles, profile, shown, charts };
}
