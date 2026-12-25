import { useState, type ReactNode } from "react";
import { Badge, Button, Drawer, Paper, Select } from "@mantine/core";
import { IconCircleCheck, IconClock, IconCoin, IconRefresh, IconTerminal2 } from "@tabler/icons-react";
import { format, median, olderRuns, profiles, sampleRuns, type Metric, type Run } from "./data";
import { RunChart } from "./RunChart";
import { RunStatus, RunTable } from "./RunTable";

const scenarios = ["dispatch-codex-cold-v1", "dispatch-codex-warm-v1"];

export function Dashboard({ state }: { state: string }) {
  const [scenario, setScenario] = useState(scenarios[0]);
  const [profile, setProfile] = useState("all");
  const [metric, setMetric] = useState<Metric>("seconds");
  const [selected, setSelected] = useState<Run>();
  const [refreshing, setRefreshing] = useState(false);
  const runs = state === "legacy" ? olderRuns : sampleRuns;
  const shown = runs.filter(run => profile === "all" || run.profile === profile)
    .map(run => scenario === scenarios[0] || run.cost === undefined
      ? run : { ...run, cost: run.cost / 2 });
  const passed = shown.filter(run => run.status === "Passed");
  return <>
    <header className="masthead">
      <div className="brand"><span className="brand-icon"><IconTerminal2 size={20} /></span><strong>Pi Bench</strong></div>
      <Badge radius="sm" variant="light" size="sm">Sample data</Badge>
    </header>
    <main className="workspace">
      <div className="page-title">
        <h1>Replay runs</h1>
        <Button variant="light" leftSection={<IconRefresh size={16} />} loading={refreshing} onClick={() => {
          setRefreshing(true);
          window.setTimeout(() => setRefreshing(false), 350);
        }}>Refresh</Button>
      </div>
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
    </main>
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
