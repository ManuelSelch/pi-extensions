import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Button, MultiSelect, SegmentedControl, Select } from "@mantine/core";
import { scenarioMetric, suiteOverall, type SuiteMetric, type SuiteRole, type SuiteSeries } from "../../domain/suite-comparison";
import type { SuiteReport, SuiteSummary } from "../../domain/suite";
import { format, heading } from "./presentation";
import { suiteApi } from "./suite-api";
import { started, suiteCard, suiteHead } from "./suite-presentation";

type Choice = { id: string; run: SuiteSummary; role: SuiteRole; label: string; option: string };
type ChartSeries = SuiteSeries & { id: string; label: string; color: string };
const colors = ["bg-slate-500", "bg-blue-600", "bg-violet-600", "bg-teal-700"];
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const labels: Record<SuiteMetric, string> = { pass: "Pass rate", time: "Agent time", tokens: "Prompt tokens", cost: "Cost per pass" };
const metricOptions = (...metrics: SuiteMetric[]) => metrics.map(value => ({ value, label: labels[value] }));
const description: Record<SuiteMetric, string> = {
  pass: "Higher is better. Incomplete scenarios show counts but no pass rate.",
  time: "Median observed agent wall time per attempt. Lower is better.",
  tokens: "Median total prompt tokens per attempt, including cached input. Lower is better.",
  cost: "Estimated cost divided by passed attempts. Lower is better.",
};

function comparisonChoices(runs: SuiteSummary[]): Choice[] {
  const choices: Choice[] = [];
  const seen = new Set<string>();
  for (const run of runs) {
    if (run.status !== "complete" || !run.comparisonKey) continue;
    function add(role: SuiteRole) {
      const profile = run[role];
      const label = `${profile.name} (${profile.revision.slice(0, 7)})`;
      choices.push({ id: `${run.id}:${role}`, run, role, label, option: `${label}, ${started(run)}` });
    }
    if (!seen.has(run.comparisonKey)) { add("baseline"); seen.add(run.comparisonKey); }
    add("candidate");
  }
  return choices;
}

function defaultComparisons(reference: Choice, choices: Choice[]) {
  const seen = new Set([reference.run[reference.role].revision]);
  return choices.filter(item => {
    if (item.run.comparisonKey !== reference.run.comparisonKey || item.id === reference.id) return false;
    const revision = item.run[item.role].revision;
    if (seen.has(revision)) return false;
    seen.add(revision);
    return true;
  }).slice(0, 2).map(item => item.id);
}

function Bar({ item, value, max, label, diverging = false }: {
  item: ChartSeries; value: number | null; max: number; label: string; diverging?: boolean;
}) {
  const width = value === null || !max ? 0 : (diverging ? 50 : 100) * Math.abs(value) / max;
  const left = diverging ? value !== null && value < 0 ? 50 - width : 50 : 0;
  const missing = value === null;
  return <div className="grid min-h-6 grid-cols-[minmax(4.5rem,1fr)_minmax(2rem,1fr)_minmax(4rem,.75fr)] items-center gap-2 text-xs sm:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)_minmax(10rem,13rem)] sm:text-sm">
    <span className="flex min-w-0 items-center gap-2 break-all"><span className={`size-2 shrink-0 rounded-full ${item.color}`} aria-hidden="true" />{item.label}</span>
    <span className={`relative h-2.5 rounded-sm ${missing ? "border border-dashed border-slate-400" : "bg-slate-100"}`} aria-hidden="true">
      {!missing && <span className={`absolute inset-y-0 rounded-sm ${item.color}`} style={{ width: `${width}%`, left: `${left}%` }} />}
      {diverging && !missing && <span className="absolute inset-y-0 left-1/2 w-px bg-slate-500" />}
    </span>
    <strong className={missing ? "font-medium text-muted" : "font-semibold tabular-nums"}>{label}</strong>
  </div>;
}

function OverallChart({ series, metric }: { series: ChartSeries[]; metric: SuiteMetric }) {
  const reference = series[0];
  const values = series.map(item => suiteOverall(item, reference, metric));
  const pass = metric === "pass";
  const max = pass ? 100 : Math.max(10, ...values.flatMap(value => value === null ? [] : [Math.abs(value)]));
  return <section className={suiteCard} aria-label="Overall profile comparison">
    <div><h2 className={heading}>{pass ? "Overall pass rate" : `Overall ${labels[metric].toLowerCase()} change`}</h2>
      <p className="text-sm text-muted">{pass ? "Each scenario has equal weight." : "Median of scenario-by-scenario changes versus the reference. Raw totals are not pooled."}</p></div>
    <div className="grid gap-1">{series.map((item, index) => {
      const value = values[index];
      const label = !pass && item.id === reference.id ? "Reference"
        : value === null ? pass ? "Incomplete" : "Unavailable"
        : pass ? `${number.format(value)}%` : Math.abs(value) < 0.05 ? "No change" : `${number.format(Math.abs(value))}% ${value < 0 ? "less" : "more"}`;
      return <Bar key={item.id} item={item} value={value} max={max} label={label} diverging={!pass} />;
    })}</div>
  </section>;
}

function ScenarioChart({ series, metric, control }: { series: ChartSeries[]; metric: SuiteMetric; control?: ReactNode }) {
  const scenarios = series[0].run.scenarios;
  const max = metric === "pass" ? 100 : Math.max(0, ...scenarios.flatMap(({ id }) => series.flatMap(item => scenarioMetric(item, id, metric).value ?? [])));
  return <section className={suiteCard} aria-label={`Profile ${labels[metric].toLowerCase()} by scenario`}>
    <div className={suiteHead}><div><h2 className={heading}>{labels[metric]} by scenario</h2><p className="text-sm text-muted">{description[metric]}</p></div>{control}</div>
    {scenarios.map(scenario => <section key={scenario.id} className="grid gap-1 border-t border-line pt-2" aria-label={scenario.name}>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3"><h3 className="text-sm font-semibold">{scenario.name}</h3><span className="text-xs text-muted">{scenario.condition}</span></div>
      {series.map(item => {
        const { value, passed, samples, planned } = scenarioMetric(item, scenario.id, metric);
        let label: string;
        if (metric === "pass") label = value === null ? `${passed}/${samples} scored, incomplete` : `${passed}/${samples} passed`;
        else if (value === null) label = "Unavailable";
        else {
          const formatted = metric === "time" ? format("elapsedMs", value) : metric === "cost" ? format("estimatedCostUsd", value) : `${number.format(value)} tokens`;
          label = `${formatted}${samples < planned ? ` (${samples}/${planned} measured)` : ""}`;
        }
        return <Bar key={item.id} item={item} value={value} max={max} label={label} />;
      })}
    </section>)}
  </section>;
}

export function SuiteRunCharts({ run }: { run: SuiteReport }) {
  const [metric, setMetric] = useState<SuiteMetric>("time");
  const series = (["baseline", "candidate"] as const).map((role, index) => ({ id: role, label: run[role].name, run, role, color: colors[index] }));
  return <>
    <ScenarioChart series={series} metric="pass" />
    <ScenarioChart series={series} metric={metric} control={
      <SegmentedControl aria-label="Scorecard efficiency metric" size="xs" value={metric} onChange={value => setMetric(value as SuiteMetric)}
        data={metricOptions("time", "tokens", "cost")} />
    } />
  </>;
}

function ComparisonCharts({ selected, metric }: { selected: Choice[]; metric: SuiteMetric }) {
  const cache = useRef(new Map<string, SuiteReport>());
  const [reports, setReports] = useState<Record<string, SuiteReport>>({});
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const ids = [...new Set(selected.map(item => item.run.id))].sort().join(",");
  useEffect(() => {
    const controller = new AbortController();
    const current = ids.split(",");
    setError(false);
    Promise.all(current.map(async id => {
      const cached = cache.current.get(id);
      if (cached) return cached;
      const data = await suiteApi.get(id, controller.signal);
      cache.current.set(id, data);
      return data;
    })).then(data => {
      if (!controller.signal.aborted) setReports(Object.fromEntries(data.map(report => [report.id, report])));
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [ids, retry]);

  const series = selected.flatMap<ChartSeries>((item, index) => {
    const run = reports[item.run.id];
    return run && run.comparisonKey === item.run.comparisonKey
      ? [{ id: item.id, run, role: item.role, label: item.label, color: colors[index] }] : [];
  });
  if (error) return <Alert color="orange" title="Couldn’t load the selected runs.">
    <Button size="xs" variant="light" onClick={() => setRetry(value => value + 1)}>Try again</Button>
  </Alert>;
  if (series.length !== selected.length) return selected.every(item => reports[item.run.id])
    ? <Alert color="orange">One of the saved reports no longer matches. Reopen Suite results to refresh the list.</Alert>
    : <p role="status" className="text-sm text-muted">Loading comparison…</p>;
  return <><OverallChart series={series} metric={metric} /><ScenarioChart series={series} metric={metric} /></>;
}

export function SuiteComparison({ runs }: { runs: SuiteSummary[] }) {
  const choices = comparisonChoices(runs);
  const [referenceId, setReference] = useState(choices[0]?.id);
  const [picked, setPicked] = useState<string[]>();
  const [metric, setMetric] = useState<SuiteMetric>("pass");
  const reference = choices.find(item => item.id === referenceId) ?? choices[0];
  if (!reference) return <section className={suiteCard} aria-label="Compare harness changes"><h2 className={heading}>Compare harness changes</h2>
    <p className="text-sm text-muted">No comparable suite runs yet. Run both profiles with the same declared provider, model, and thinking settings, then compare them here.</p>
  </section>;
  const available = choices.filter(item => item.run[item.role].revision !== reference.run[reference.role].revision
    && item.run.comparisonKey === reference.run.comparisonKey);
  const selection = picked?.filter(id => available.some(item => item.id === id)) ?? defaultComparisons(reference, available);
  const compared = available.filter(item => selection.includes(item.id));
  function selectReference(id: string | null) {
    const next = choices.find(item => item.id === id);
    if (!next) return;
    setReference(next.id);
    setPicked(next.run.comparisonKey === reference.run.comparisonKey
      ? selection.map(item => item === next.id ? reference.id : item)
      : defaultComparisons(next, choices));
  }
  const option = (item: Choice) => ({ value: item.id, label: item.option });
  return <div className="grid gap-3">
    <section className={suiteCard} aria-label="Compare harness changes">
      <div><h2 className={heading}>Compare harness changes</h2><p className="text-sm text-muted">Each series is one saved run. Scenarios, original baseline, and declared model settings must match.</p></div>
      <div className="flex flex-wrap items-end gap-3">
        <Select className="grow basis-52" label="Reference" value={reference.id} data={choices.map(option)} onChange={selectReference} allowDeselect={false} searchable />
        <MultiSelect className="min-w-0 grow-2 basis-72" label="Compare with" placeholder="Choose saved profiles or revisions" value={selection} data={available.map(item => ({ ...option(item), disabled: compared.some(other =>
            other.id !== item.id && other.run[other.role].revision === item.run[item.role].revision) }))}
          maxValues={3} onChange={setPicked} searchable />
        <SegmentedControl aria-label="Comparison metric" size="sm" value={metric} onChange={value => setMetric(value as SuiteMetric)}
          data={metricOptions("pass", "time", "tokens")} />
      </div>
    </section>
    {compared.length ? <ComparisonCharts selected={[reference, ...compared]} metric={metric} />
      : <section className={suiteCard}><p className="text-sm text-muted">Choose a matching saved profile or revision to compare with the reference.</p></section>}
  </div>;
}
