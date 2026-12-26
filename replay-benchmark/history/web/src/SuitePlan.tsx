import { Badge, Button, Table } from "@mantine/core";
import { IconPlayerPlay } from "@tabler/icons-react";
import type { SuitePlan as Plan, SuiteSummary } from "../../domain/suite";
import { heading, panel } from "./presentation";
import { scenarioCount, suiteCard, suiteHead, suiteTable } from "./suite-presentation";

export function SuitePlan({ plan, latest, busy, blocked, launch, view }: {
  plan: Plan; latest?: SuiteSummary; busy: boolean; blocked: boolean; launch: () => void; view: (id: string) => void;
}) {
  const shared = Object.entries(plan.baseline.settings).filter(([key, value]) => plan.candidate.settings[key] === value);
  return <div className="grid gap-3">
    <section className={suiteCard} aria-label="Saved suite plan">
      <div className={suiteHead}><h2 className={heading}>Benchmark suite</h2><Badge color="gray" variant="light">Saved suite</Badge></div>
      <div className="overflow-hidden rounded-lg border border-line">
        <dl className="m-0 grid grid-cols-2 divide-x divide-line bg-accent-wash/60">
          {(["baseline", "candidate"] as const).map(role => <div key={role} className="min-w-0 px-3 py-2.5">
            <dt className="text-xs font-medium text-muted">{role === "baseline" ? "Baseline" : "Candidate"}</dt>
            <dd className="m-0 mt-0.5 text-sm font-semibold wrap-anywhere">{plan[role].name}</dd>
          </div>)}
        </dl>
        <section className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-line px-3 py-2" aria-label="Shared settings">
          <h3 className="m-0 shrink-0 text-xs font-semibold">Shared settings</h3>
          {shared.length ? <dl className="m-0 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs">
            {shared.map(([key, value]) => <div key={key} className="flex min-w-0 max-w-full items-baseline gap-x-1.5">
              <dt className="min-w-0 wrap-anywhere text-muted">{key}</dt>
              <dd className="m-0 min-w-0 font-medium wrap-anywhere">{value}</dd>
            </div>)}
          </dl> : <p className="text-xs text-muted">No matching settings listed</p>}
        </section>
      </div>
      <Table.ScrollContainer minWidth={490}><Table className={suiteTable} horizontalSpacing="md" verticalSpacing="sm" aria-label="Planned attempts by scenario">
        <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>Condition</Table.Th><Table.Th>Attempts per profile</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{plan.scenarios.map(scenario => <Table.Tr key={scenario.id}><Table.Th scope="row">{scenario.name}</Table.Th>
          <Table.Td>{scenario.condition}</Table.Td><Table.Td>{plan.perProfile} each</Table.Td></Table.Tr>)}</Table.Tbody>
      </Table></Table.ScrollContainer>
      <details className="border-t border-line pt-2 text-sm">
        <summary className="cursor-pointer font-semibold">Run order</summary>
        <Table.ScrollContainer minWidth={520}><Table className={`${suiteTable} mt-2`} aria-label="Profile order by scenario and round">
          <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th>{Array.from({ length: plan.perProfile }, (_, index) => <Table.Th key={index}>Round {index + 1}</Table.Th>)}</Table.Tr></Table.Thead>
          <Table.Tbody>{plan.scenarios.map(scenario => <Table.Tr key={scenario.id}><Table.Th scope="row">{scenario.name}</Table.Th>
            {Array.from({ length: plan.perProfile }, (_, index) => <Table.Td key={index}>{plan.schedule.filter(step => step.scenario === scenario.id && step.round === index + 1)
              .map(step => step.role === "baseline" ? "Baseline" : "Candidate").join(" → ")}</Table.Td>)}</Table.Tr>)}</Table.Tbody>
        </Table></Table.ScrollContainer>
      </details>
      <div className={`${suiteHead} border-t border-line pt-3`}>
        <div className="text-sm"><strong>{scenarioCount(plan.scenarios.length)}, {plan.attempts} attempts</strong>
          {blocked && <p className="text-muted">Wait for the scenario run to finish before starting the suite.</p>}</div>
        <Button onClick={launch} disabled={blocked} loading={busy} leftSection={<IconPlayerPlay size={16} />}>Run {plan.attempts} attempts</Button>
      </div>
    </section>
    {latest && <section className={`${panel} ${suiteHead} p-4`}><h2 className={heading}>Latest suite run</h2>
      <Button variant="subtle" onClick={() => view(latest.id)}>View scorecard</Button></section>}
  </div>;
}
