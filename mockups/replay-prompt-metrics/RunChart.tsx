import { Badge, Paper, Select } from "@mantine/core";
import { format, metrics, profiles, type Metric, type Run } from "./data";

const colors = { Baseline: "var(--baseline)", "Codex pruning": "var(--candidate)" };

export function RunChart({ runs, metric, setMetric, select }: {
  runs: Run[]; metric: Metric; setMetric: (m: Metric) => void; select: (run: Run) => void;
}) {
  const ordered = [...runs].sort((a, b) => a.id - b.id);
  const measured = ordered.some(run => run[metric] !== undefined);
  const max = Math.max(0, ...ordered.map(run => run[metric] ?? 0));
  const step = metric === "seconds" ? Math.max(15, Math.ceil(max / 60) * 15)
    : metric === "cost" ? Math.max(.05, Math.ceil(max / .2) * .05)
      : Math.max(1, Math.ceil(max / 4));
  const w = 860, h = 192, start = 64, stop = 825, top = 14, bottom = 158;
  const x = (index: number) => ordered.length < 2 ? (start + stop) / 2 : start + 10 + index * (stop - start - 20) / (ordered.length - 1);
  const y = (val: number) => bottom - val / (step * 4) * (bottom - top);
  return <Paper className="chart panel" data-element="performance-chart">
    <div className="chart-heading">
      <div><h2>Run comparison</h2><p>{metrics[metric].description}</p></div>
      <Select aria-label="Chart metric" value={metric} onChange={v => { if (v && v in metrics) setMetric(v as Metric); }}
        data={(Object.keys(metrics) as Metric[]).map(value => ({ value, label: metrics[value].label }))} size="xs" allowDeselect={false} />
    </div>
    {measured ? <div className="plot-scroll">
      <svg viewBox={`0 0 ${w} ${h}`} className="plot" role="group" aria-label={`Run comparison by ${metrics[metric].label}`}>
        {[4, 3, 2, 1, 0].map(t => <g key={t}>
          <line x1={start} y1={y(t * step)} x2={stop} y2={y(t * step)} className="gridline" />
          <text x={start - 11} y={y(t * step) + 4} textAnchor="end">{format(t * step, metric)}</text>
        </g>)}
        {ordered.map((run, i) => <text key={run.id} x={x(i)} y={bottom + 24} textAnchor="middle">#{run.id}</text>)}
        {profiles.map(profile => {
          const points = ordered.flatMap((run, i) => {
            const value = run[metric];
            return value === undefined || run.profile !== profile ? [] : [{ run, x: x(i), y: y(value), value }];
          });
          return <g key={profile}>
            <polyline fill="none" stroke={colors[profile]} strokeWidth="2" points={points.map(p => `${p.x},${p.y}`).join(" ")} />
            {points.map(p => <g key={p.run.id} className="chart-point" tabIndex={0} role="button"
              aria-label={`Open run ${p.run.id}, ${profile}, ${format(p.value, metric)}, ${p.run.status}`}
              onClick={() => select(p.run)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(p.run); } }}>
              <circle cx={p.x} cy={p.y} r="15" fill="transparent" />
              <circle cx={p.x} cy={p.y} r="5" fill={p.run.status === "Passed" ? colors[profile] : "white"}
                stroke={colors[profile]} strokeWidth="2.5" />
            </g>)}
          </g>;
        })}
      </svg>
    </div> : <div className="no-chart">No measured runs for this selection.</div>}
    <div className="legend" aria-label="Chart legend">
      {profiles.filter(profile => runs.some(run => run.profile === profile && run[metric] !== undefined)).map(profile =>
        <span key={profile}><i style={{ backgroundColor: colors[profile] }} />{profile}</span>)}
      <Badge color="gray" variant="light" size="xs">Unknown values omitted</Badge>
    </div>
  </Paper>;
}
