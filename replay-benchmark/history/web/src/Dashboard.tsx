import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Tabs } from "@mantine/core";
import { IconAlertTriangle, IconPlus, IconRefresh, IconTerminal2 } from "@tabler/icons-react";
import type { ApiError, Catalog, Comparison } from "../../domain/comparison";
import { ComparisonRun, isLive } from "./ComparisonRun";
import { ComparisonSetup, emptySetup, type Setup } from "./ComparisonSetup";
import { ComparisonRequestError, comparisonApi } from "./comparison-api";
import { SuitePlan } from "./SuitePlan";
import { SavedSuiteScorecard, SuiteResults } from "./SuiteResults";
import { SuiteProgress } from "./SuiteScorecard";
import { suiteIsLive, useSuites } from "./use-suites";
import styles from "./comparison.module.css";

const emptyCatalog: Catalog = { scenarios: [], profiles: [] };

export function Dashboard() {
  const [tab, setTab] = useState<string | null>("suite");
  const [resultId, setResultId] = useState<string>();
  const suite = useSuites();
  const suiteBusy = !!suite.active || suite.busy;
  const latest = suite.runs?.find(item => !suiteIsLive(item.status));
  const [catalog, setCatalog] = useState<Catalog>(emptyCatalog);
  const [setup, setSetup] = useState<Setup>(emptySetup);
  const [selected, setSelected] = useState<string>();
  const [comparisons, setComparisons] = useState<Comparison[]>([]);
  const [catalogState, setCatalogState] = useState<"loading" | "ready" | "error">("loading");
  const [pollError, setPollError] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [catalogRefresh, setCatalogRefresh] = useState(0);

  const active = comparisons.find(item => isLive(item.status))?.id;
  const open = comparisons.find(item => item.id === selected);
  const hasCatalog = catalog.scenarios.length > 0 && catalog.profiles.length >= 2;

  function update(data: Comparison) {
    setComparisons(items => [data, ...items.filter(item => item.id !== data.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  useEffect(() => {
    const controller = new AbortController();
    comparisonApi.catalog(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setCatalog(data);
      setSetup(value => ({
        ...value, scenarioId: value.scenarioId || data.scenarios[0]?.id || "",
        baselineId: value.baselineId || data.profiles[0]?.id || "",
        candidateId: value.candidateId || data.profiles[1]?.id || "",
      }));
      setCatalogState("ready");
    }).catch(() => { if (!controller.signal.aborted) setCatalogState("error"); });
    return () => controller.abort();
  }, [catalogRefresh]);

  useEffect(() => {
    const controller = new AbortController();
    comparisonApi.list(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      const live = data.find(item => isLive(item.status));
      if (!live) return;
      setComparisons(items => items.some(item => item.id === live.id) ? items : [...items, live]);
      setSelected(id => id ?? live.id);
    }).catch(() => { /* Launches are still guarded by the dashboard server. */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: number;
    async function poll(id: string) {
      try {
        const data = await comparisonApi.get(id, controller.signal);
        if (controller.signal.aborted) return;
        setPollError(false);
        update(data);
        if (!isLive(data.status)) return;
      } catch {
        if (controller.signal.aborted) return;
        setPollError(true);
      }
      timer = window.setTimeout(() => { void poll(id); }, 1000);
    }
    timer = window.setTimeout(() => { void poll(active); }, 500);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [active]);

  async function act(run: () => Promise<Comparison>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await run();
      update(result);
      setSelected(result.id);
    } catch (failure) {
      setError(failure instanceof ComparisonRequestError
        ? { error: failure.message, changes: failure.changes }
        : { error: "Couldn’t reach the dashboard. Refresh before trying again." });
    } finally { locked.current = false; setBusy(false); }
  }

  function launch() {
    const scenario = catalog.scenarios.find(item => item.id === setup.scenarioId);
    const baseline = catalog.profiles.find(item => item.id === setup.baselineId);
    const candidate = catalog.profiles.find(item => item.id === setup.candidateId);
    if (!scenario || !baseline || !candidate || active || suiteBusy) return;
    const ref = ({ id, revision }: { id: string; revision: string }) => ({ id, revision });
    void act(() => comparisonApi.launch({ scenario: ref(scenario), baseline: ref(baseline), candidate: ref(candidate), perProfile: setup.perProfile }));
  }

  function refreshCatalog() {
    setError(undefined);
    setCatalogState("loading");
    setCatalogRefresh(n => n + 1);
  }

  function showComparison(id: string) {
    setError(undefined);
    setSelected(id);
    setTab("comparison");
  }

  function viewScorecard(id: string) {
    setResultId(id);
    setTab("results");
  }

  function reviewCurrent() {
    if (open) setSetup({
      scenarioId: open.scenario.id, baselineId: open.baseline.id, candidateId: open.candidate.id, perProfile: open.perProfile,
    });
    setSelected(undefined);
    refreshCatalog();
  }

  return <>
    <a className="sr-only focus:not-sr-only" href="#dashboard">Skip to dashboard</a>
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex h-15.5 max-w-[73rem] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-accent-wash text-accent"><IconTerminal2 size={20} /></span>Pi Bench
        </div>
        <Badge radius="sm" variant="light" size="sm" className="normal-case">Local dashboard</Badge>
      </div>
    </header>
    <main id="dashboard" className="mx-auto max-w-[73rem] px-4 pt-5 pb-12 sm:px-6">
      <Tabs value={tab} onChange={setTab} keepMounted>
        <Tabs.List>
          <Tabs.Tab value="comparison">Run scenario</Tabs.Tab>
          <Tabs.Tab value="suite">Run suite</Tabs.Tab>
          <Tabs.Tab value="results">Suite results</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="comparison" className="pt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-[35px]">{open ? "Scenario run" : "Run scenario"}</h1>
            {open && !active && <Button variant="subtle" leftSection={<IconPlus size={16} />} onClick={() => { setSelected(undefined); setError(undefined); }}>New scenario run</Button>}
            {active && open?.id !== active && <Button variant="light" onClick={() => showComparison(active)}>View active scenario run</Button>}
          </div>
          {error && <Alert className="mb-3" color="orange" icon={<IconAlertTriangle size={18} />} title={error.error} role="alert">
            {error.changes && <>
              <ul className="mb-2 list-disc pl-4">{error.changes.map(change => <li key={change.role}><strong className="capitalize">{change.role}:</strong> {change.detail}</li>)}</ul>
              <Button size="xs" variant="light" color="orange" onClick={reviewCurrent}>Review current inputs</Button>
            </>}
          </Alert>}
          {pollError && <p role="status" className="mb-3 text-sm text-muted">Progress connection lost. Retrying…</p>}
          {suiteBusy && <Alert className="mb-3">Wait for the suite to finish or cancel it before running a scenario.</Alert>}
          {open ? <ComparisonRun comparison={open} busy={busy} anotherLive={suiteBusy || (!!active && active !== open.id)}
            cancel={() => { void act(() => comparisonApi.cancel(open.id)); }}
            rerun={() => { void act(() => comparisonApi.rerun(open.id)); }} />
            : catalogState !== "ready" || !hasCatalog ? <div className={styles.progress}>
              {catalogState === "loading" ? <p role="status">Loading saved scenarios and profiles…</p> : <>
                <p>{catalogState === "error" ? "Couldn’t load the saved scenario inputs." : "Save a scenario and two profiles for this dashboard."}</p>
                <div><Button variant="light" leftSection={<IconRefresh size={16} />} onClick={refreshCatalog}>Refresh saved inputs</Button></div>
              </>}
            </div> : <ComparisonSetup catalog={catalog} setup={setup} setSetup={setSetup} launch={launch} busy={busy || !!active || suiteBusy} />}
        </Tabs.Panel>
        <Tabs.Panel value="suite" className="pt-6">
          <h1 className="mb-4 text-2xl font-bold tracking-tight sm:text-[35px]">Run suite</h1>
          {suite.actionError && <Alert className="mb-3" color="orange">{suite.actionError}</Alert>}
          {suite.pollError && <p role="status" className="mb-3 text-sm text-muted">Progress connection lost. Retrying…</p>}
          {suite.current ? <SuiteProgress run={suite.current} busy={suite.busy} cancel={suite.cancel} review={suite.reviewPlan} view={viewScorecard} />
            : suite.active ? <p role="status">Loading active suite run…</p>
            : suite.planError ? <Alert color="orange" title={suite.planError}><Button variant="light" onClick={suite.refreshPlan}>Refresh saved suite</Button></Alert>
            : suite.plan === undefined ? <p role="status">Loading saved suite…</p>
            : suite.plan ? <SuitePlan plan={suite.plan} latest={latest} busy={suite.busy} blocked={!!active || busy} launch={suite.launch} view={viewScorecard} />
            : <Alert title="No saved suite configured">Add a suite file to the results directory, then refresh.
              <div className="mt-2"><Button variant="light" onClick={suite.refreshPlan}>Refresh saved suite</Button></div></Alert>}
          {suite.actionError && !suite.current && suite.plan && <Button className="mt-3" variant="light" onClick={suite.refreshPlan}>Review current plan</Button>}
        </Tabs.Panel>
        <Tabs.Panel value="results" className="pt-6">
          <h1 className="mb-4 text-2xl font-bold tracking-tight sm:text-[35px]">Suite results</h1>
          <div hidden={!!resultId}><SuiteResults runs={suite.runs} unavailable={suite.listError} open={viewScorecard} review={() => setTab("suite")} refresh={suite.refreshList} /></div>
          {resultId && <SavedSuiteScorecard key={resultId} id={resultId} back={() => setResultId(undefined)} />}
        </Tabs.Panel>
      </Tabs>
    </main>
  </>;
}
