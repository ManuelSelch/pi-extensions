import { Select } from "@mantine/core";
import type { ScenarioChart } from "../../domain/history-view";
import { heading, keys, metrics, panel, type Metric } from "./presentation";
import { ScenarioPlot } from "./ScenarioPlot";

export function RunChart({ charts, allScenarios, colorProfiles, metric, selectMetric, selectRun }: {
  charts: ScenarioChart[];
  allScenarios: boolean;
  colorProfiles: string[];
  metric: Metric;
  selectMetric: (metric: Metric) => void;
  selectRun: (id: string) => void;
}) {
  return <section className={`${panel} mb-3.5 px-4 py-3.5`} aria-labelledby="chart-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className={heading} id="chart-title">Run comparison</h2>
        <p className="text-xs text-muted">
          {metrics[metric].description ?? `${metrics[metric].label} by attempt`}
          {allScenarios && " (separate scales per scenario)"}
        </p>
      </div>
      <Select className="w-full max-w-[15rem]" aria-label="Chart metric" size="xs" value={metric} allowDeselect={false}
        data={keys.map(value => ({ value, label: metrics[value].label }))}
        onChange={value => { const key = keys.find(k => k === value); if (key) selectMetric(key); }} />
    </div>
    {charts.length ? charts.map(chart => <ScenarioPlot key={chart.scenario}
      chart={chart} showScenario={allScenarios} colorProfiles={colorProfiles} metric={metric} selectRun={selectRun} />)
      : <p className="grid min-h-26 place-items-center text-sm text-muted">No saved runs match these filters.</p>}
  </section>;
}
