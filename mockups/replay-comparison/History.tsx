import { Badge, Button, Drawer, Paper, Select } from "@mantine/core";
import { IconCircleCheck, IconClock, IconCoin, IconRefresh } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { RunChart } from "../replay-prompt-metrics/RunChart";
import { RunStatus, RunTable } from "../replay-prompt-metrics/RunTable";
import { format, median, profiles, sampleRuns, type Metric, type Run } from "../replay-prompt-metrics/data";
import type { Comparison } from "./sample";

const scenarios = ["dispatch-codex-cold-v1", "dispatch-codex-warm-v1"];

export function History({ comparisons, selectComparison, activeId }: {
  comparisons: Comparison[];
  selectComparison: (id: number) => void;
  activeId?: number;
}) {
  const [scenario, setScenario] = useState(scenarios[0]);
  const [profile, setProfile] = useState("all");
  const [metric, setMetric] = useState<Metric>("seconds");
  const [selected, setSelected] = useState<Run>();
  const [refreshing, setRefreshing] = useState(false);
  const shown = sampleRuns.filter(run => profile === "all" || run.profile === profile)
    .map(run => scenario === scenarios[0] || run.cost === undefined ? run : { ...run, cost: run.cost / 2 });
  const passed = shown.filter(run => run.status === "Passed");

  return <>
    <div className="page-title">
      <h1>Replay runs</h1>
      <Button variant="light" leftSection={<IconRefresh size={16} />} loading={refreshing} onClick={() => {
        setRefreshing(true);
        window.setTimeout(() => setRefreshing(false), 350);
      }}>Refresh</Button>
    </div>
    {comparisons.length > 0 && <section className="panel comparison-history" aria-labelledby="comparison-history-heading">
      <h2 id="comparison-history-heading">Comparisons</h2>
      <ul>{comparisons.map(item => <li key={item.id}>
        <button type="button" className="run-id" onClick={() => selectComparison(item.id)} disabled={activeId !== undefined && item.id !== activeId}>
          #{item.id} {item.snapshot.scenario.name}
        </button>
        <span>{item.snapshot.baseline.name} vs {item.snapshot.candidate.name}</span>
        <Badge variant="light" color={item.status === "cancelled" ? "gray" : item.status === "running" ? "blue" : "teal"}>{item.status}</Badge>
      </li>)}</ul>
    </section>}
    <div className="filters" data-element="history-filters">
      <Select aria-label="Scenario" size="sm" value={scenario} data={scenarios} allowDeselect={false}
        onChange={value => { if (value) { setScenario(value); setProfile("all"); } }} />
      <Select aria-label="Profile filter" size="sm" value={profile} data={[{ value: "all", label: "All profiles" }, ...profiles]}
        allowDeselect={false} onChange={value => { if (value) setProfile(value); }} />
    </div>
    <div className="summary">
      <Summary icon={<IconCircleCheck size={18}/>} label="Passed" value={`${passed.length} / ${shown.length}`} detail="Finished attempts" />
      <Summary icon={<IconClock size={18}/>} label="Median wall time" value={format(median(passed.map(r => r.seconds)), "seconds")} detail="Passed runs" />
      <Summary icon={<IconCoin size={18}/>} label="Median est. cost" value={format(median(passed.map(r => r.cost)), "cost")} detail={`${passed.length} priced passes`} />
    </div>
    <RunChart runs={shown} metric={metric} setMetric={setMetric} select={setSelected} />
    <RunTable runs={shown} select={setSelected} />
    <Drawer title="Run details" position="right" opened={!!selected} onClose={() => setSelected(undefined)} size="sm">
      {selected && <div className="details" data-element="run-details">
        <RunStatus run={selected} />
        <dl>
          <dt>Scenario</dt><dd>{scenario}</dd>
          <dt>Profile</dt><dd>{selected.profile}</dd>
          <dt>Started</dt><dd>{selected.day}, {selected.time}</dd>
          <dt>Wall time</dt><dd>{format(selected.seconds, "seconds")}</dd>
          <dt>Estimated cost</dt><dd>{format(selected.cost, "cost")}</dd>
          <dt>Peak context</dt><dd>{format(selected.context, "context")}</dd>
          <dt>Total prompt tokens</dt><dd>{format(selected.totalPromptTokens, "totalPromptTokens")}</dd>
          <dt>Avg. prompt after first</dt><dd>{format(selected.averagePromptTokensAfterFirst, "averagePromptTokensAfterFirst")}</dd>
        </dl>
      </div>}
    </Drawer>
  </>;
}

function Summary({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return <Paper className="panel stat"><span className="stat-label">{icon}{label}</span><strong>{value}</strong><small>{detail}</small></Paper>;
}
