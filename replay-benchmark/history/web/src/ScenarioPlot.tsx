import { useId } from "react";
import type { ScenarioChart } from "../../domain/history-view";
import { format, metrics, outcomes, seriesColor, type Metric } from "./presentation";

const chartLimit = 24;

export function ScenarioPlot({ chart, showScenario, colorProfiles, metric, selectRun }: {
  chart: ScenarioChart;
  showScenario: boolean;
  colorProfiles: string[];
  metric: Metric;
  selectRun: (id: string) => void;
}) {
  const titleId = useId();
  const { attempts, scenario } = chart;
  const recent = attempts.slice(0, chartLimit).reverse();
  const measured = recent.some(({ run }) => run[metric] !== null);
  const max = Math.max(0, ...recent.map(({ run }) => run[metric] ?? 0));
  const step = metric === "estimatedCostUsd" ? Math.max(.001, Math.ceil(max * 250) / 1000) : Math.max(1, Math.ceil(max / 4));
  const x = (index: number) => recent.length === 1 ? 438 : 87 + index * 742 / Math.max(1, recent.length - 1);
  const y = (value: number) => 158 - value / (step * 4) * 144;
  const plotted = colorProfiles.flatMap((name, i) => {
    const points = recent.flatMap(({ run, number }, j) => {
      const value = run[metric];
      return value === null || run.profile !== name ? [] : [{ run, number, x: x(j), y: y(value), value }];
    });
    return points.length ? [{ name, color: seriesColor(i), points }] : [];
  });

  return <div className={showScenario ? "mt-3 border-t border-line pt-3" : undefined} role={showScenario ? "group" : undefined}
    aria-labelledby={showScenario ? titleId : undefined}>
    {(showScenario || attempts.length > chartLimit) && <div className="flex flex-wrap items-baseline justify-between gap-2">
      {showScenario && <h3 id={titleId} className="text-sm font-semibold break-words">{scenario}</h3>}
      <span className="text-xs text-muted">
        {attempts.length > chartLimit ? `Latest ${chartLimit} of ${attempts.length} attempts`
          : `${attempts.length} ${attempts.length === 1 ? "attempt" : "attempts"}`}
      </span>
    </div>}
    {measured ? <>
      <div className="overflow-auto pt-2">
        <svg viewBox="0 0 860 191" className={`mx-auto block w-full min-w-[35rem] text-[11px] text-muted ${showScenario ? "max-h-44" : "max-h-56"}`}
          role="group" aria-label={`${scenario}: ${metrics[metric].label}, attempts ordered from oldest to newest`}>
          {[4, 3, 2, 1, 0].map(tick => <g key={tick}>
            <line x1="67" x2="842" y1={y(tick * step)} y2={y(tick * step)} className="stroke-line" />
            <text x="58" y={y(tick * step) + 4} textAnchor="end" fill="currentColor">{format(metric, tick * step)}</text>
          </g>)}
          {recent.map(({ run, number }, i) => (recent.length < 13 || i % 2 === 0 || i === recent.length - 1) &&
            <text key={run.id} x={x(i)} y="181" textAnchor="middle" fill="currentColor">#{number}</text>)}
          {plotted.map(({ name, color, points }) => <g key={name}>
            <polyline fill="none" stroke={color} strokeWidth="2" points={points.map(p => `${p.x},${p.y}`).join(" ")} />
            {points.map(({ run, number, x, y, value }) =>
              <g key={run.id} role="button" className="group cursor-pointer" tabIndex={0}
                aria-label={`Open attempt ${number}, ${run.profileName ?? name}, ${format(metric, value)}, ${outcomes[run.outcome].label}`}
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
  </div>;
}
