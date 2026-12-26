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
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div className="rounded-lg bg-accent-wash px-3 py-2"><dt className="text-xs text-muted">Baseline</dt><dd className="font-semibold">{plan.baseline.name}</dd></div>
        <div className="rounded-lg bg-accent-wash px-3 py-2"><dt className="text-xs text-muted">Candidate</dt><dd className="font-semibold">{plan.candidate.name}</dd></div>
        <div className="rounded-lg bg-accent-wash px-3 py-2"><dt className="text-xs text-muted">Shared settings</dt>
          {shared.length ? shared.map(([key, value]) => <dd key={key}>{key}: {value}</dd>) : <dd>No matching settings listed</dd>}</div>
      </dl>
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
