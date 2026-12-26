import { useEffect, useRef, useState } from "react";
import type { SuitePlan, SuiteReport, SuiteSummary } from "../../domain/suite";
import { ComparisonRequestError } from "./comparison-api";
import { suiteApi } from "./suite-api";

export const suiteIsLive = (status: SuiteSummary["status"]) => status === "running" || status === "cancelling";
export const suiteError = (error: unknown) => error instanceof ComparisonRequestError ? error.message : "Couldn’t reach the local dashboard.";

export function useSuites() {
  const [plan, setPlan] = useState<SuitePlan | null>();
  const [planError, setPlanError] = useState<string>();
  const [planRefresh, setPlanRefresh] = useState(0);
  const [runs, setRuns] = useState<SuiteSummary[]>();
  const [listError, setListError] = useState(false);
  const [listRefresh, setListRefresh] = useState(0);
  const [current, setCurrent] = useState<SuiteReport>();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const [pollError, setPollError] = useState(false);
  const locked = useRef(false);
  const active = runs?.find(run => suiteIsLive(run.status))?.id;

  function refreshPlan() {
    setPlan(undefined);
    setPlanError(undefined);
    setActionError(undefined);
    setPlanRefresh(value => value + 1);
  }
  function update(data: SuiteSummary) {
    setRuns(items => [data, ...(items ?? []).filter(item => item.id !== data.id)].sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
  }

  useEffect(() => {
    const controller = new AbortController();
    suiteApi.plan(controller.signal).then(result => {
      if (!controller.signal.aborted) setPlan(result.plan);
    }).catch(error => { if (!controller.signal.aborted) setPlanError(suiteError(error)); });
    return () => controller.abort();
  }, [planRefresh]);

  useEffect(() => {
    const controller = new AbortController();
    suiteApi.list(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setListError(false);
      setRuns(existing => {
        const known = new Map((existing ?? []).map(run => [run.id, run]));
        for (const run of data) {
          const previous = known.get(run.id);
          if (!previous || suiteIsLive(previous.status) || !suiteIsLive(run.status)) known.set(run.id, run);
        }
        return [...known.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      });
    }).catch(() => { if (!controller.signal.aborted) setListError(true); });
    return () => controller.abort();
  }, [listRefresh]);

  useEffect(() => {
    if (!active) return;
    const id = active;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const report = await suiteApi.get(id, controller.signal);
        if (controller.signal.aborted) return;
        setPollError(false);
        update(report);
        setCurrent(report);
        if (!suiteIsLive(report.status)) return;
      } catch {
        if (controller.signal.aborted) return;
        setPollError(true);
      }
      timer = window.setTimeout(() => { void poll(); }, 750);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [active]);

  async function act(run: () => Promise<SuiteReport>, cancel = false) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setActionError(undefined);
    try {
      const report = await run();
      if (!cancel) {
        setCurrent(report);
        update(report);
      }
    } catch (error) {
      setActionError(suiteError(error));
      setListRefresh(value => value + 1);
    } finally { locked.current = false; setBusy(false); }
  }

  return {
    plan, planError, runs, listError, current, active, busy, actionError, pollError, refreshPlan,
    refreshList: () => setListRefresh(value => value + 1),
    reviewPlan: () => { setCurrent(undefined); refreshPlan(); },
    launch: () => { if (plan && !active) void act(() => suiteApi.launch(plan.revision)); },
    cancel: () => { if (current && suiteIsLive(current.status)) void act(() => suiteApi.cancel(current.id), true); },
  };
}
