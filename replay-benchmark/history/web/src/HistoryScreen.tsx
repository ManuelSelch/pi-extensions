import { useEffect, useState, type ReactNode } from "react";
import { Alert, Badge, Button, Select } from "@mantine/core";
import { IconAlertCircle, IconCircleCheck, IconClock, IconCoin, IconRefresh, IconTerminal2 } from "@tabler/icons-react";
import { historySchema, type History } from "../../domain/run";
import { RunChart } from "./RunChart";
import { RunDetails } from "./RunDetails";
import { RunTable } from "./RunTable";
import { format, median, panel, type Metric } from "./presentation";

export function HistoryScreen() {
  const [history, setHistory] = useState<History>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [scenario, setScenario] = useState<string>();
  const [profile, setProfile] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>("elapsedMs");
  const [selectedId, setSelectedId] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    async function read() {
      try {
        const response = await fetch("/api/runs", { signal: controller.signal });
        if (!response.ok) throw new Error("History not available");
        const data = historySchema.parse(await response.json());
        if (!controller.signal.aborted) setHistory(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void read();
    return () => controller.abort();
  }, [refresh]);

  const allRuns = history?.runs ?? [];
  const scenarioNames = [...new Set(allRuns.map(run => run.scenario))];
  const activeScenario = scenario && scenarioNames.includes(scenario) ? scenario : scenarioNames[0];
  const attempts = allRuns.filter(run => run.scenario === activeScenario);
  const profileNames = [...new Set(attempts.map(run => run.profile))].sort();
  const activeProfile = profile && profileNames.includes(profile) ? profile : null;
  const shown = attempts.filter(run => !activeProfile || run.profile === activeProfile);
  const passed = shown.filter(run => run.outcome === "passed");
  const priced = passed.filter(run => run.estimatedCostUsd !== null);

  return <>
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex h-15.5 max-w-[73rem] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-accent-wash text-accent"><IconTerminal2 size={20} /></span>Pi Bench
        </div>
        <Badge radius="sm" variant="light" size="sm" className="normal-case">Read-only</Badge>
      </div>
    </header>
    <main className="mx-auto max-w-[73rem] px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[35px]">Replay runs</h1>
        <Button variant="light" leftSection={<IconRefresh size={16} />} loading={loading} onClick={() => setRefresh(n => n + 1)}>Refresh</Button>
      </div>
      {error && <Alert className="mt-4" color="red" title="Couldn’t load run history" icon={<IconAlertCircle size={18} />}>
        {history ? "Showing the last loaded results. Refresh to try again." : "Check the configured results directory, then refresh."}
      </Alert>}
      {(history?.skipped ?? 0) > 0 && <Alert className="mt-4" color="yellow" role="status">{history?.skipped} unreadable {history?.skipped === 1 ? "report was" : "reports were"} skipped.</Alert>}
      {history && (allRuns.length === 0 ?
        <section className={`${panel} mt-5 p-7 text-center`}><h2 className="text-base font-semibold">No saved runs</h2>
          <p className="mt-2 text-sm text-muted">After a CLI attempt finishes, refresh to load its result.</p></section>
        : <>
          <div className="my-4.5 flex flex-wrap gap-3">
            <Select className="w-full max-w-[17rem]" aria-label="Scenario" value={activeScenario ?? null} data={scenarioNames} allowDeselect={false}
              onChange={value => { if (value) { setScenario(value); setProfile(null); } }} />
            <Select className="w-40" aria-label="Profile filter" value={activeProfile === null ? "all" : `profile:${activeProfile}`}
              data={[{ value: "all", label: "All profiles" }, ...profileNames.map(name => ({ value: `profile:${name}`, label: name }))]}
              allowDeselect={false} onChange={value => setProfile(value?.startsWith("profile:") ? value.slice(8) : null)} />
          </div>
          <div className="mb-3.5 grid grid-cols-3 gap-1.5 sm:gap-3">
            <Summary icon={<IconCircleCheck size={18} />} label="Passed" value={shown.length ? `${passed.length} / ${shown.length}` : "—"} detail="Finished attempts" />
            <Summary icon={<IconClock size={18} />} label="Median wall time" value={format("elapsedMs", median(passed.map(r => r.elapsedMs)))} detail="Passed runs" />
            <Summary icon={<IconCoin size={18} />} label="Median est. cost" value={format("estimatedCostUsd", median(priced.map(r => r.estimatedCostUsd)))} detail={`${priced.length} priced passes`} />
          </div>
          <RunChart runs={shown} profileNames={profileNames} metric={metric} selectMetric={setMetric} selectRun={setSelectedId} />
          <RunTable runs={shown} profileNames={profileNames} selectRun={setSelectedId} />
        </>)}
      {!history && loading && <p className="my-7 text-sm text-muted" role="status">Loading run history…</p>}
    </main>
    <RunDetails run={allRuns.find(run => run.id === selectedId)} close={() => setSelectedId(undefined)} />
  </>;
}

function Summary({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return <section className={`${panel} flex flex-col gap-1 p-2.5 sm:px-4 sm:py-3`}>
    <span className="flex items-center gap-1 text-[11px] font-medium text-muted sm:gap-2 sm:text-xs">
      <span className="hidden text-accent sm:inline-flex">{icon}</span>{label}
    </span>
    <strong className="text-xl leading-tight font-bold tracking-tight tabular-nums sm:text-[28px]">{value}</strong>
    <small className="text-[11px] text-muted sm:text-xs">{detail}</small>
  </section>;
}
