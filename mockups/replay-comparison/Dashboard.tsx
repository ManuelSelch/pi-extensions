import { useEffect, useRef, useState } from "react";
import { Badge, Button, Tabs } from "@mantine/core";
import { IconPlus, IconTerminal2 } from "@tabler/icons-react";
import { ComparisonRun } from "./ComparisonRun";
import { ComparisonSetup } from "./ComparisonSetup";
import { History } from "./History";
import { attempt, defaults, example, resolveSample, type Comparison, type Setup, type Snapshot } from "./sample";

export function Dashboard({ state }: { state: "setup" | "mixed" | "changed" }) {
  const [setup, setSetup] = useState<Setup>(defaults);
  const [tab, setTab] = useState<string | null>("comparison");
  const [selected, setSelected] = useState(state === "setup" ? 0 : 1);
  const [comparisons, setComparisons] = useState<Comparison[]>(() => state === "setup" ? [] : [example(state)]);
  const counter = useRef(comparisons.length);
  const open = comparisons.find(item => item.id === selected);
  const running = comparisons.find(item => item.status === "running");

  useEffect(() => {
    if (!running) return;
    const timeout = window.setTimeout(() => setComparisons(items => items.map(item => {
      if (item.id !== running.id || item.status !== "running") return item;
      const attempts = [...item.attempts, attempt(item.attempts.length)];
      return { ...item, attempts, status: attempts.length === item.snapshot.perProfile * 2 ? "complete" : "running" };
    })), 1850);
    return () => window.clearTimeout(timeout);
  }, [running]);

  function launch(snapshot: Snapshot) {
    if (running) return;
    const id = ++counter.current;
    setComparisons(items => [{ id, snapshot, attempts: [], status: "running" }, ...items]);
    setSelected(id);
    setTab("comparison");
  }

  return <>
    <header className="masthead">
      <div className="brand"><span className="brand-icon"><IconTerminal2 size={20} /></span><strong>Pi Bench</strong></div>
      <Badge radius="sm" variant="light" size="sm">Simulation only</Badge>
    </header>
    <main className="workspace comparison-workspace">
      <Tabs value={tab} onChange={setTab} keepMounted>
        <Tabs.List>
          <Tabs.Tab value="comparison">Run comparison</Tabs.Tab>
          <Tabs.Tab value="history">History</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="comparison" className="dashboard-tab">
          <div className="page-title">
            <h1>{open ? "Comparison" : "Run comparison"}</h1>
            {open && !running && <Button variant="subtle" leftSection={<IconPlus size={16} />} onClick={() => setSelected(0)}>New comparison</Button>}
          </div>
          {open
            ? <ComparisonRun key={open.id} comparison={open}
                cancel={() => setComparisons(items => items.map(item => item.id === open.id && item.status === "running" ? { ...item, status: "cancelled" } : item))}
                rerun={() => launch(open.snapshot)}
                review={() => {
                  const { scenarioId, baselineId, candidateId, perProfile } = open.snapshot;
                  setSetup({ scenarioId, baselineId, candidateId, perProfile });
                  setSelected(0);
                }} />
            : <ComparisonSetup setup={setup} setSetup={setSetup} launch={() => launch(resolveSample(setup))} />}
        </Tabs.Panel>
        <Tabs.Panel value="history" className="dashboard-tab">
          <History comparisons={comparisons} selectComparison={id => { setSelected(running?.id ?? id); setTab("comparison"); }} activeId={running?.id} />
        </Tabs.Panel>
      </Tabs>
    </main>
  </>;
}
