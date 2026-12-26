import { Badge, Button, Table } from "@mantine/core";
import { IconPlayerPlay } from "@tabler/icons-react";
import { cases, pair, profileNames, schedule } from "./sample";

export function SuitePlan({ launch, openLatest }: { launch: () => void; openLatest?: () => void }) {
  return <div className="suite-stack">
    <section className="panel suite-card" data-element="suite-plan">
      <div className="suite-heading">
        <h2>Replay pilot</h2>
        <Badge variant="light" color="gray">Saved suite</Badge>
      </div>
      <dl className="suite-profiles" data-element="suite-profiles">
        <div><dt>Baseline</dt><dd><i className="profile-mark baseline" />{profileNames.baseline}</dd></div>
        <div><dt>Candidate</dt><dd><i className="profile-mark candidate" />{profileNames.candidate}</dd></div>
        <div><dt>Shared settings</dt><dd>GPT-6.2 Sol, medium thinking</dd><small>OpenAI Codex</small></div>
      </dl>
      <Table.ScrollContainer minWidth={490}>
        <Table horizontalSpacing="md" verticalSpacing="sm" aria-label="Planned attempts by scenario">
          <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>Condition</Table.Th><Table.Th>Attempts per profile</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{cases.map(scenario => <Table.Tr key={scenario.id}>
            <Table.Th scope="row">{scenario.name}</Table.Th><Table.Td>{scenario.condition}</Table.Td><Table.Td>3 each</Table.Td>
          </Table.Tr>)}</Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <details className="suite-order" data-element="suite-run-order">
        <summary>Run order</summary>
        <Table.ScrollContainer minWidth={600}><Table aria-label="Profile order by scenario and round">
          <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th>{[1, 2, 3].map(round => <Table.Th key={round}>Round {round}</Table.Th>)}</Table.Tr></Table.Thead>
          <Table.Tbody>{cases.map((scenario, i) => <Table.Tr key={scenario.id}><Table.Th scope="row">{scenario.name}</Table.Th>
            {[1, 2, 3].map(round => <Table.Td key={round}>{pair(i, round).map(role => role === "baseline" ? "Baseline" : "Candidate").join(" → ")}</Table.Td>)}
          </Table.Tr>)}</Table.Tbody>
        </Table></Table.ScrollContainer>
      </details>
      <div className="launch-bar" data-element="suite-launch">
        <span><strong>{cases.length} scenarios, {schedule.length} attempts</strong><small>Docker required for ASM-29 grading</small></span>
        <Button onClick={launch} leftSection={<IconPlayerPlay size={16} />}>Run {schedule.length} attempts</Button>
      </div>
    </section>
    {openLatest && <section className="panel suite-card suite-heading" data-element="latest-suite">
      <h2>Latest suite run</h2><Button variant="subtle" onClick={openLatest}>View scorecard</Button>
    </section>}
  </div>;
}
