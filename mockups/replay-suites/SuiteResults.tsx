import { Button, Table } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import { RunStatus } from "./SuiteScorecard";
import { profileNames, qualitySummary, runDate, schedule, type Run } from "./sample";

export function SuiteResults({ runs, openScorecard, reviewPlan }: {
  runs: Run[];
  openScorecard: (run: Run) => void;
  reviewPlan: () => void;
}) {
  if (!runs.length) return <section className="panel suite-card" data-element="no-suite-results">
    <div className="suite-heading">
      <h2>No suite runs yet</h2>
      <Button variant="light" onClick={reviewPlan}>Go to Run suite</Button>
    </div>
    <p className="suite-caption">Results appear here after a suite run ends.</p>
  </section>;

  return <section className="panel suite-card" data-element="saved-suite-runs">
    <div className="suite-heading"><h2>Replay pilot</h2></div>
    <Table.ScrollContainer minWidth={700}>
      <Table horizontalSpacing="md" verticalSpacing="sm" aria-label="Saved suite runs">
        <Table.Thead><Table.Tr><Table.Th>Started</Table.Th><Table.Th>Profiles</Table.Th><Table.Th>Status</Table.Th>
          <Table.Th>Result</Table.Th><Table.Th aria-label="Scorecard" /></Table.Tr></Table.Thead>
        <Table.Tbody>{runs.map(run => <Table.Tr key={run.id}>
          <Table.Th scope="row"><time dateTime={run.startedAt}>{runDate(run)}</time></Table.Th>
          <Table.Td>{profileNames.baseline} vs {profileNames.candidate}</Table.Td>
          <Table.Td><RunStatus run={run} /></Table.Td>
          <Table.Td>{run.incomplete ? "Grader error" : run.status === "cancelled" ? `${run.count} of ${schedule.length} finished` : qualitySummary}</Table.Td>
          <Table.Td><Button variant="subtle" size="compact-sm" rightSection={<IconChevronRight size={14} />}
            aria-label={`View scorecard for ${runDate(run)}`} onClick={() => openScorecard(run)}>View scorecard</Button></Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  </section>;
}
