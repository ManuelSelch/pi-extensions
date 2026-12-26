import { useState } from "react";
import { MultiSelect, SegmentedControl, Select } from "@mantine/core";
import { metricValue, names, quality, runDate, scenarios, type Role, type Run } from "./data";

type Metric = "pass" | "time" | "tokens";
type Series = { id: string; run: Run; role: Role; label: string; tone: string };
const tones = ["ochre", "slate", "aqua", "blue", "violet"];
const percent = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const labels: Record<Metric, string> = { pass: "Pass rate", time: "Agent time", tokens: "Prompt tokens" };
const descriptions: Record<Metric, string> = {
  pass: "Higher is better. Rates use scored attempts; incomplete scenarios have no rate shown.",
  time: "Median agent wall time per attempt. Lower is better.",
  tokens: "Median total prompt tokens per attempt, including cached input. Lower is better.",
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2;
}

function Bar({ series, label, value, max }: { series: Series; label: string; value: number | null; max: number }) {
  return <div className="viz-series-row">
    <span className="viz-series-name" title={series.label}><i className={`viz-dot ${series.tone}`} />{series.label}</span>
    <span aria-hidden="true" className={`viz-track${value === null ? " viz-missing" : ""}`}>
      {value !== null && <span className={`viz-fill ${series.tone}`} style={{ width: `${max ? 100 * value / max : 0}%` }} />}
    </span>
    <strong className={value === null ? "viz-series-value viz-muted" : "viz-series-value"}>{label}</strong>
  </div>;
}

function Overall({ series, metric }: { series: Series[]; metric: Metric }) {
  if (metric === "pass") return <section className="panel viz-card" data-element="overall-pass-rate">
    <div><h2>Overall pass rate</h2><p>Each of the {scenarios.length} scenarios has equal weight.</p></div>
    <div className="viz-overall-rows">{series.map(item => {
      const scores = scenarios.map(scenario => quality(item.run.rows[scenario.id], item.role));
      const rate = scores.some(row => row.scored < row.total) ? null : 100 * scores.reduce((sum, row) => sum + row.passed / row.scored, 0) / scores.length;
      return <Bar key={item.label} series={item} value={rate} max={100} label={rate === null ? "Incomplete" : `${percent.format(rate)}%`} />;
    })}</div>
  </section>;
  const reference = series[0];
  const changes = series.slice(1).map(item => {
    const ratios = scenarios.flatMap(({ id }) => {
      const base = reference.run.rows[id][reference.role][metric];
      const value = item.run.rows[id][item.role][metric];
      return base !== null && base > 0 && value !== null ? [100 * (value / base - 1)] : [];
    });
    return { item, value: ratios.length === scenarios.length ? median(ratios) : null };
  });
  const bound = Math.max(10, ...changes.flatMap(({ value }) => value === null ? [] : [Math.abs(value)]));
  return <section className="panel viz-card" data-element="overall-efficiency-change">
    <div><h2>Overall {labels[metric].toLowerCase()} change</h2><p>Median of scenario-by-scenario changes versus {reference.label}; no raw totals are pooled.</p></div>
    <div className="viz-overall-rows">
      <div className="viz-series-row">
        <span className="viz-series-name"><i className="viz-dot reference" />{reference.label}</span>
        <span className="viz-track viz-diverging" aria-hidden="true" /><strong className="viz-series-value">Reference</strong>
      </div>
      {changes.map(({ item, value }) => <div key={item.label} className="viz-series-row">
        <span className="viz-series-name"><i className={`viz-dot ${item.tone}`} />{item.label}</span>
        <span className={`viz-track viz-diverging${value === null ? " viz-missing" : ""}`} aria-hidden="true">
          {value !== null && <span className={`viz-fill ${item.tone}`} style={{ width: `${50 * Math.abs(value) / bound}%`, left: value < 0 ? `${50 + 50 * value / bound}%` : "50%" }} />}
        </span>
        <strong className="viz-series-value">{value === null ? "Unavailable" : Math.abs(value) < 0.05 ? "No change" : `${percent.format(Math.abs(value))}% ${value < 0 ? "less" : "more"}`}</strong>
      </div>)}
    </div>
  </section>;
}

function PerScenario({ series, metric }: { series: Series[]; metric: Metric }) {
  const max = metric === "pass" ? 100 : Math.max(0, ...scenarios.flatMap(({ id }) => series.flatMap(item => item.run.rows[id][item.role][metric] ?? [])));
  return <section className="panel viz-card" data-element="profile-comparison-by-scenario">
    <div><h2>{labels[metric]} by scenario</h2><p>{descriptions[metric]}</p></div>
    <div className="viz-scenario-grid">{scenarios.map(scenario => <section key={scenario.id} className="viz-scenario" aria-label={scenario.name}>
      <div className="viz-scenario-heading"><h3>{scenario.name}</h3><span className="viz-muted">{scenario.condition}</span></div>
      {series.map(item => {
        const row = item.run.rows[scenario.id];
        if (metric !== "pass") {
          const value = row[item.role][metric];
          return <Bar key={item.label} series={item} value={value} max={max} label={metricValue(value, metric)} />;
        }
        const score = quality(row, item.role);
        const value = score.scored === score.total ? 100 * score.passed / score.scored : null;
        const label = value === null ? `${score.passed}/${score.scored} scored, incomplete` : `${score.passed}/${score.scored} passed`;
        return <Bar key={item.label} series={item} value={value} max={max} label={label} />;
      })}
    </section>)}</div>
  </section>;
}

export function ProfileComparison({ runs }: { runs: Run[] }) {
  const [picked, setPicked] = useState(["s4", "s5"]);
  const [metric, setMetric] = useState<Metric>("pass");
  const [referenceId, setReferenceId] = useState("stock");
  const library: Series[] = [
    { id: "stock", run: runs[runs.length - 1], role: "baseline", label: names.baseline, tone: "reference" },
    ...runs.map((run, i): Series => ({ id: run.id, run, role: "candidate", label: run.candidate, tone: tones[i] })),
  ];
  const reference = { ...(library.find(item => item.id === referenceId) ?? library[0]), tone: "reference" };
  const series = [reference, ...library.filter(item => picked.includes(item.id))];
  const options = library.map(item => ({ value: item.id, label: `${item.label} (${runDate(item.run).split(",")[0]})` }));
  function changeReference(value: string | null) {
    if (!value) return;
    setPicked(current => current.map(id => id === value ? referenceId : id));
    setReferenceId(value);
  }
  return <div className="viz-stack">
    <section className="panel viz-card" data-element="profile-comparison-controls">
      <div><h2>Compare harness changes</h2><p>One saved run per profile or revision. The scenarios and model settings match.</p></div>
      <div className="viz-comparison-controls">
        <Select label="Reference" data={options} value={referenceId} onChange={changeReference} allowDeselect={false} />
        <MultiSelect label="Compare with" placeholder="Choose profiles or revisions" value={picked} maxValues={3} onChange={setPicked}
          data={options.filter(item => item.value !== referenceId)} />
        <SegmentedControl aria-label="Comparison metric" size="sm" value={metric} onChange={value => setMetric(value as Metric)}
          data={(Object.keys(labels) as Metric[]).map(value => ({ value, label: labels[value] }))} />
      </div>
    </section>
    {picked.length ? <><Overall series={series} metric={metric} /><PerScenario series={series} metric={metric} /></>
      : <section className="panel viz-card"><p>Choose at least one saved profile or revision to compare with {reference.label}.</p></section>}
  </div>;
}
