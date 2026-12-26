import { useEffect, useState } from "react";
import { Alert, Badge, Button, Tabs } from "@mantine/core";
import { IconTerminal2 } from "@tabler/icons-react";
import { ComparisonRun } from "../replay-comparison/ComparisonRun";
import { ComparisonSetup } from "../replay-comparison/ComparisonSetup";
import { defaults, example, type Comparison } from "../replay-comparison/sample";
import { SuitePlan } from "./SuitePlan";
import { SuiteProgress, SuiteScorecard } from "./SuiteScorecard";
import { SuiteResults } from "./SuiteResults";
import { sampleRuns, schedule, type Run, type State } from "./sample";

type SuiteSession = { current?: Run; saved: Run[] };

function updateRun(session: SuiteSession, run: Run): SuiteSession {
  if (session.current?.id !== run.id || session.current.status !== "running") return session;
  return { current: run, saved: run.status === "running" ? session.saved : [run, ...session.saved] };
}

export function Dashboard({ state }: { state: State }) {
  const [tab, setTab] = useState<string | null>(state === "setup" || state === "unavailable" ? "suite" : "results");
  const [setup, setSetup] = useState(defaults);
  const [comparison, setComparison] = useState<Comparison>();
  const [{ current: run, saved }, setSession] = useState<SuiteSession>(() => ({
    saved: state === "empty" || state === "unavailable" ? [] : sampleRuns,
  }));
  const [selectedId, setSelectedId] = useState(state === "complete" ? sampleRuns[0].id : state === "incomplete" ? sampleRuns[1].id : undefined);
  const selected = saved.find(item => item.id === selectedId);

  function openScorecard(item: Run) {
    setSelectedId(item.id);
    setTab("results");
  }

  useEffect(() => {
    if (run?.status !== "running") return;
    const timeout = window.setTimeout(() => {
      const count = run.count + 1;
      setSession(session => updateRun(session, { ...run, count, status: count === schedule.length ? "complete" : "running" }));
    }, 470);
    return () => window.clearTimeout(timeout);
  }, [run]);

  return <>
    <header className="masthead">
      <div className="brand"><span className="brand-icon"><IconTerminal2 size={20} /></span><strong>Pi Bench</strong></div>
      <Badge radius="sm" variant="light" size="sm">Simulation only</Badge>
    </header>
    <main className="workspace comparison-workspace">
      <Tabs value={tab} onChange={setTab} keepMounted>
        <Tabs.List>
          <Tabs.Tab value="comparison">Run scenario</Tabs.Tab>
          <Tabs.Tab value="suite">Run suite</Tabs.Tab>
          <Tabs.Tab value="results">Suite results</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="comparison" className="dashboard-tab">
          <div className="page-title">
            <h1>{comparison ? "Scenario run" : "Run scenario"}</h1>
            {comparison && <Button variant="subtle" onClick={() => setComparison(undefined)}>New scenario run</Button>}
          </div>
          {run?.status === "running" ? <Alert>Wait for the suite to finish or cancel it before running a scenario.</Alert>
            : comparison ? <ComparisonRun comparison={comparison} cancel={() => setComparison(undefined)}
              rerun={() => setComparison(example("mixed"))} review={() => setComparison(undefined)} />
            : <ComparisonSetup setup={setup} setSetup={setSetup} launch={() => setComparison(example("mixed"))} launchLabel="Run scenario" />}
        </Tabs.Panel>
        <Tabs.Panel value="suite" className="dashboard-tab">
          <div className="page-title"><h1>Run suite</h1></div>
          {state === "unavailable" ? <Alert title="No saved suite configured">Open Pi Bench with a saved suite to review and run its plan.</Alert>
            : run ? <SuiteProgress run={run}
              cancel={() => setSession(session => updateRun(session, { ...run, status: "cancelled" }))}
              review={() => setSession(session => ({ ...session, current: undefined }))}
              openScorecard={() => openScorecard(run)} />
            : <SuitePlan launch={() => {
              const now = new Date();
              const current: Run = { id: String(now.getTime()), startedAt: now.toISOString(), count: 0, status: "running" };
              setSession(session => ({ ...session, current }));
            }} openLatest={saved[0] ? () => openScorecard(saved[0]) : undefined} />}
        </Tabs.Panel>
        <Tabs.Panel value="results" className="dashboard-tab">
          <div className="page-title"><h1>Suite results</h1></div>
          {selected ? <SuiteScorecard run={selected} back={() => setSelectedId(undefined)} />
            : <SuiteResults runs={saved} openScorecard={openScorecard} reviewPlan={() => setTab("suite")} />}
        </Tabs.Panel>
      </Tabs>
    </main>
  </>;
}
