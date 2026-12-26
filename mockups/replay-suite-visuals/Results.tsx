import { Badge, Button, Table } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import { names, points, runDate, runDelta, type Run } from "./data";
import { ProfileComparison } from "./ProfileComparison";

export function RunStatus({ run }: { run: Run }) {
  const incomplete = runDelta(run) === null;
  return <Badge variant="light" color={incomplete ? "yellow" : "teal"}>{incomplete ? "Incomplete" : "Complete"}</Badge>;
}

export function Results({ runs, open }: { runs: Run[]; open: (run: Run) => void }) {
  return <div className="viz-stack">
    <ProfileComparison runs={runs} />
    <section className="panel viz-card" data-element="saved-suite-runs">
      <div className="viz-head"><h2>Saved runs</h2><span className="viz-muted">{runs.length} suite runs</span></div>
      <Table.ScrollContainer minWidth={620}><Table className="viz-table" horizontalSpacing="md" verticalSpacing="sm" aria-label="Suite runs, newest first">
        <Table.Thead><Table.Tr><Table.Th>Started (UTC)</Table.Th><Table.Th>Profiles</Table.Th><Table.Th>Status</Table.Th>
          <Table.Th>Pass-rate change</Table.Th><Table.Th aria-label="Open scorecard" /></Table.Tr></Table.Thead>
        <Table.Tbody>{[...runs].reverse().map(run => {
          const value = runDelta(run);
          return <Table.Tr key={run.id}><Table.Th scope="row"><time dateTime={run.date}>{runDate(run)}</time></Table.Th>
            <Table.Td>{names.baseline} vs {run.candidate}</Table.Td><Table.Td><RunStatus run={run} /></Table.Td>
            <Table.Td>{value === null ? <span className="viz-muted">Not scored</span> : points(value)}</Table.Td>
            <Table.Td><Button variant="subtle" size="compact-sm" rightSection={<IconChevronRight size={14} />}
              aria-label={`View scorecard for ${runDate(run)}`} onClick={() => open(run)}>View scorecard</Button></Table.Td></Table.Tr>;
        })}</Table.Tbody>
      </Table></Table.ScrollContainer>
    </section>
  </div>;
}
