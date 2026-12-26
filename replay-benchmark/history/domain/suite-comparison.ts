import type { SuiteReport } from "./suite.ts";

export type SuiteRole = "baseline" | "candidate";
export type SuiteMetric = "pass" | "time" | "tokens" | "cost";
export type SuiteSeries = { run: SuiteReport; role: SuiteRole };

export function scenarioMetric(series: SuiteSeries, id: string, metric: SuiteMetric) {
  const row = series.run.rows.find(item => item.id === id);
  const profile = row?.profiles.find(item => item.role === series.role);
  const planned = series.run.perProfile;
  if (metric === "pass") {
    const passed = profile?.passed ?? 0;
    const scored = profile?.scored ?? 0;
    return { value: scored === planned ? 100 * passed / scored : null, samples: scored, planned, passed };
  }
  if (metric === "tokens") {
    const tokens = row?.promptTokens[series.role];
    return { value: tokens?.median ?? null, samples: tokens?.samples ?? 0, planned };
  }
  if (metric === "cost") return { value: profile?.costPerPassUsd ?? null, samples: profile?.costSamples ?? 0, planned };
  return { value: profile?.medianAgentMs ?? null, samples: profile?.wallSamples ?? 0, planned };
}

export function suiteOverall(series: SuiteSeries, reference: SuiteSeries, metric: SuiteMetric) {
  if (!series.run.comparisonKey || series.run.comparisonKey !== reference.run.comparisonKey) return null;
  const values: number[] = [];
  for (const { id } of reference.run.scenarios) {
    const { value } = scenarioMetric(series, id, metric);
    if (value === null) return null;
    if (metric === "pass") values.push(value);
    else {
      const base = scenarioMetric(reference, id, metric).value;
      if (base === null || base <= 0) return null;
      values.push(100 * (value / base - 1));
    }
  }
  if (!values.length) return null;
  if (metric === "pass") return values.reduce((sum, value) => sum + value, 0) / values.length;
  values.sort((a, b) => a - b);
  return (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2;
}
