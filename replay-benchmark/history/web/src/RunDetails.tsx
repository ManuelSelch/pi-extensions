import { Drawer } from "@mantine/core";
import type { Run } from "../../domain/run";
import { RunStatus } from "./RunTable";
import { format, timestamp } from "./presentation";

export function RunDetails({ run, close }: { run?: Run; close: () => void }) {
  const fields: [string, string][] = run ? [
    ["Scenario", run.scenario], ["Profile", run.profile], ["Started", timestamp(run)],
    ["Wall time", format("elapsedMs", run.elapsedMs)], ["Estimated cost", format("estimatedCostUsd", run.estimatedCostUsd)],
    ["Peak context", format("peakPromptTokens", run.peakPromptTokens)], ["Turns", run.turns?.toString() ?? "—"],
    ["Start commit", run.start?.slice(0, 12) ?? "—"], ["Result ID", run.id],
  ] : [];
  return <Drawer title="Run details" position="right" opened={!!run} onClose={close} size="sm">
    {run && <>
      <RunStatus run={run} />
      <dl className="grid grid-cols-[7rem_1fr] gap-2 text-sm">
        {fields.map(([name, value]) => <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd className="m-0 break-all">{value}</dd></div>)}
      </dl>
      {run.checks.length > 0 ? <ul className="m-0 space-y-2 border-t border-line p-0 pt-3 text-sm">
        {run.checks.map((check, index) => <li className="flex justify-between gap-2" key={`${check.id}-${index}`}>
          <span>{check.id}</span><span className="capitalize text-muted">{check.outcome}</span>
        </li>)}
      </ul> : <p className="text-sm text-muted">No check results recorded.</p>}
    </>}
  </Drawer>;
}
