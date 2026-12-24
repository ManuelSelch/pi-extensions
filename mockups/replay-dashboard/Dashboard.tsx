import { useEffect, useState } from "react";
import { Badge, Button, Drawer, Modal, Paper, Select } from "@mantine/core";
import { IconActivity, IconAlertCircle, IconCircleCheck, IconClock, IconCoin, IconPlayerPlay, IconTerminal2 } from "@tabler/icons-react";
import { format, median, profiles, sampleRuns, scenarios, type Metric, type Profile, type Run } from "./data";
import { RunChart } from "./RunChart";
import { RunStatus, RunTable } from "./RunTable";

export function Dashboard({ state }: { state: string }) {
  const [runs, setRuns] = useState(state === "ready" ? sampleRuns : []);
  const [scenario, setScenario] = useState("ext-1");
  const [profile, setProfile] = useState("all");
  const [metric, setMetric] = useState<Metric>("seconds");
  const [selectedId, setSelectedId] = useState<number>();
  const [launch, setLaunch] = useState(false);
  const [nextProfile, setNextProfile] = useState<Profile>("Baseline");
  const active = runs.find(r => r.status === "Running");
  const selected = runs.find(r => r.id === selectedId);
  const shown = runs.filter(r => r.scenario === scenario && (profile === "all" || r.profile === profile));
  const finished = shown.filter(r => r.status !== "Running");
  const passed = finished.filter(r => r.status === "Passed");
  const priced = passed.filter(r => r.cost !== undefined);
  const visibleScenario = scenarios.find(s => s.value === scenario)?.label;

  useEffect(() => {
    if (!active) return;
    const id = setTimeout(() => setRuns(old => old.map(run => run.id === active.id && run.status === "Running"
      ? { ...run, status: "Passed", seconds: 58, cost: .142, context: 12600 }
      : run)), 5000);
    return () => clearTimeout(id);
  }, [active]);

  function start() {
    const id = Math.max(21, ...runs.map(run => run.id)) + 1;
    setRuns(old => [{ id, day: "Dec 24", time: "14:10", scenario, profile: nextProfile, status: "Running" }, ...old]);
    setProfile("all");
    setLaunch(false);
  }

  return <>
    <header className="masthead">
      <div className="brand"><span className="brand-icon"><IconTerminal2 size={20} stroke={1.9} /></span><strong>Pi Bench</strong></div>
      <Badge color="blue" radius="sm" variant="light" size="sm">Sample data</Badge>
    </header>
    <main className="workspace">
      <div className="page-title">
        <h1>Replay runs</h1>
        <Button data-element="new-run" leftSection={<IconPlayerPlay size={16} />} onClick={() => setLaunch(true)} disabled={!!active || state === "error"}>New run</Button>
      </div>
      <div className="filters" data-element="history-filters">
        <Select aria-label="Scenario" size="sm" value={scenario} data={scenarios} allowDeselect={false}
          onChange={v => { if (v) setScenario(v); }} />
        <Select aria-label="Profile filter" size="sm" value={profile} data={[{ value: "all", label: "All profiles" }, ...profiles]} allowDeselect={false}
          onChange={v => { if (v) setProfile(v); }} />
      </div>
      {active && <div className="active-run" role="status">
        <span><IconActivity size={17} /> Running #{active.id} with {active.profile}</span>
        <Button variant="light" size="compact-xs" color="blue" onClick={() => setRuns(old => old.map(r => r.id === active.id ? { ...r, status: "Cancelled" } : r))}>Cancel</Button>
      </div>}
      {state === "error" ? <Paper className="panel error-state" role="alert">
        <IconAlertCircle size={22} /> <div><h2>Couldn’t load run history</h2><p>The local results folder is unavailable.</p></div>
      </Paper> : <>
        <div className="summary" data-element="run-summary">
          <Summary icon={<IconCircleCheck size={18}/>} label="Passed" value={finished.length ? `${passed.length} / ${finished.length}` : "—"} detail="Finished attempts" />
          <Summary icon={<IconClock size={18}/>} label="Median wall time" value={format(median(passed.map(r => r.seconds)), "seconds")} detail="Passed runs" />
          <Summary icon={<IconCoin size={18}/>} label="Median est. cost" value={format(median(priced.map(r => r.cost)), "cost")} detail={`${priced.length} priced passes`} />
        </div>
        <RunChart runs={shown} metric={metric} setMetric={setMetric} select={r => setSelectedId(r.id)} />
        <RunTable runs={shown} select={r => setSelectedId(r.id)} />
      </>}
    </main>
    <Modal title="New replay run" opened={launch} onClose={() => setLaunch(false)} centered size="sm">
      <p className="dialog-scenario">{visibleScenario}</p>
      <Select label="Profile" value={nextProfile} data={[...profiles]} allowDeselect={false}
        onChange={v => { if (v === "Baseline" || v === "Turn meter") setNextProfile(v); }} />
      <div className="dialog-actions">
        <Button variant="subtle" color="gray" onClick={() => setLaunch(false)}>Cancel</Button>
        <Button onClick={start}>Simulate run</Button>
      </div>
    </Modal>
    <Drawer title={selected ? `Run #${selected.id}` : "Run details"} position="right" opened={!!selected} onClose={() => setSelectedId(undefined)} size="sm">
      {selected && <div className="details" data-element="run-details">
        <RunStatus run={selected} />
        <dl>
          <dt>Scenario</dt><dd>{scenarios.find(s => s.value === selected.scenario)?.label}</dd>
          <dt>Profile</dt><dd>{selected.profile}</dd>
          <dt>Started</dt><dd>{selected.day}, {selected.time}</dd>
          <dt>Wall time</dt><dd>{format(selected.seconds, "seconds")}</dd>
          <dt>Estimated cost</dt><dd>{format(selected.cost, "cost")}</dd>
          <dt>Peak context</dt><dd>{format(selected.context, "context")}</dd>
        </dl>
        {(selected.status === "Agent failed" || selected.status === "Checks failed") && <div className="run-error">
          {selected.status === "Agent failed" ? "Pi did not start. Grading was skipped." : "The independent checker rejected this submission."}
        </div>}
      </div>}
    </Drawer>
  </>;
}

function Summary({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return <Paper className="panel stat"><span className="stat-label">{icon}{label}</span><strong>{value}</strong><small>{detail}</small></Paper>;
}
