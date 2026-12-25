import { Select } from "@mantine/core";
import type { Run } from "../../domain/run";
import { heading, format, keys, metrics, outcomes, panel, seriesColor, type Metric } from "./presentation";

const chartLimit = 24;
export function RunChart({ runs, profileNames, metric, selectMetric, selectRun }: {
  runs: Run[]; profileNames: string[]; metric: Metric; selectMetric: (metric: Metric) => void; selectRun: (id: string) => void;
}) {
  const recent = runs.slice(0, chartLimit).reverse();
  const measured = recent.some(run => run[metric] !== null);
  const max = Math.max(0, ...recent.map(run => run[metric] ?? 0));
  const step = metric === "estimatedCostUsd" ? Math.max(.001, Math.ceil(max * 250) / 1000) : Math.max(1, Math.ceil(max / 4));
  const x = (index: number) => recent.length === 1 ? 438 : 87 + index * 742 / Math.max(1, recent.length - 1);
  const y = (value: number) => 158 - value / (step * 4) * 144;
  const plotted = profileNames.flatMap((name, i) => {
    const points = recent.flatMap((run, j) => {
      const value = run[metric];
      return value === null || run.profile !== name ? [] : [{ run, x: x(j), y: y(value), value }];
    });
    return points.length ? [{ name, color: seriesColor(i), points }] : [];
  });

  return <section className={`${panel} mb-3.5 px-4 py-3.5`} aria-labelledby="chart-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className={heading} id="chart-title">Run comparison</h2>
        <p className="text-xs text-muted">{metrics[metric].description ?? `${metrics[metric].label} by attempt`}
          {runs.length > chartLimit && ` (${chartLimit} latest)`}</p>
      </div>
      <Select className="w-full max-w-[15rem]" aria-label="Chart metric" size="xs" value={metric} allowDeselect={false}
        data={keys.map(value => ({ value, label: metrics[value].label }))}
        onChange={value => { const key = keys.find(k => k === value); if (key) selectMetric(key); }} />
    </div>
    {measured ? <>
      <div className="overflow-auto pt-2">
        <svg viewBox="0 0 860 191" className="mx-auto block max-h-56 w-full min-w-[35rem] text-[11px] text-muted"
          role="group" aria-label={`Run comparison by ${metrics[metric].label}; attempts are ordered from oldest to newest`}>
          {[4, 3, 2, 1, 0].map(tick => <g key={tick}>
            <line x1="67" x2="842" y1={y(tick * step)} y2={y(tick * step)} className="stroke-line" />
            <text x="58" y={y(tick * step) + 4} textAnchor="end" fill="currentColor">{format(metric, tick * step)}</text>
          </g>)}
          {recent.map((run, i) => (recent.length < 13 || i % 2 === 0 || i === recent.length - 1) &&
            <text key={run.id} x={x(i)} y="181" textAnchor="middle" fill="currentColor">#{runs.length - runs.indexOf(run)}</text>)}
          {plotted.map(({ name, color, points }) => <g key={name}>
            <polyline fill="none" stroke={color} strokeWidth="2" points={points.map(p => `${p.x},${p.y}`).join(" ")} />
            {points.map(({ run, x, y, value }) =>
              <g key={run.id} role="button" className="group cursor-pointer" tabIndex={0}
                aria-label={`Open attempt ${runs.length - runs.indexOf(run)}, ${name}, ${format(metric, value)}, ${outcomes[run.outcome].label}`}
                onClick={() => selectRun(run.id)}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectRun(run.id); }
                }}>
                <circle cx={x} cy={y} r="13" fill="transparent" />
                <circle cx={x} cy={y} r="5" className="group-hover:[r:7] group-focus-visible:[r:7]" stroke={color}
                  strokeWidth="2.5" fill={run.outcome === "passed" ? color : "white"} />
              </g>)}
          </g>)}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
        {plotted.map(series => <span className="inline-flex items-center gap-1.5" key={series.name}>
          <i className="size-2 rounded-full" style={{ backgroundColor: series.color }} />{series.name}
        </span>)}
        <span>Unknown values omitted</span>
      </div>
    </> : <p className="grid min-h-26 place-items-center text-sm text-muted">No measured runs for this selection.</p>}
  </section>;
}
