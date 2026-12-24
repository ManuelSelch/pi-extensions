import { ActionIcon, Badge, Paper, Table } from "@mantine/core";
import { IconArrowUpRight, IconHistory } from "@tabler/icons-react";
import { format, type Run } from "./data";

const tone = { Passed: "teal", "Checks failed": "orange", "Agent failed": "red", Running: "blue", Cancelled: "gray" };
export function RunStatus({ run }: { run: Run }) {
  return <Badge radius="sm" variant="light" color={tone[run.status]} className="status">{run.status}</Badge>;
}

export function RunTable({ runs, select }: { runs: Run[]; select: (run: Run) => void }) {
  return <Paper className="panel history" data-element="run-history">
    <div className="history-heading"><h2><IconHistory size={17} /> Run history</h2><span>{runs.length} {runs.length === 1 ? "attempt" : "attempts"}</span></div>
    {runs.length ? <Table.ScrollContainer minWidth={720}>
      <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
        <Table.Thead><Table.Tr>
          <Table.Th>Run</Table.Th><Table.Th>Profile</Table.Th><Table.Th>Result</Table.Th>
          <Table.Th className="numeric">Wall time</Table.Th><Table.Th className="numeric">Est. cost</Table.Th>
          <Table.Th className="numeric">Peak context</Table.Th><Table.Th><span className="sr-only">Details</span></Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>{runs.map(run => <Table.Tr key={run.id}>
          <Table.Td><button className="run-id" onClick={() => select(run)}>#{run.id}</button><span className="stamp">{run.day}, {run.time}</span></Table.Td>
          <Table.Td><span className={`profile-mark ${run.profile === "Baseline" ? "baseline" : "candidate"}`} />{run.profile}</Table.Td>
          <Table.Td><RunStatus run={run} /></Table.Td>
          <Table.Td className="numeric">{format(run.seconds, "seconds")}</Table.Td>
          <Table.Td className="numeric">{format(run.cost, "cost")}</Table.Td>
          <Table.Td className="numeric">{format(run.context, "context")}</Table.Td>
          <Table.Td><ActionIcon aria-label={`Open details for run ${run.id}`} onClick={() => select(run)} color="gray" variant="subtle"><IconArrowUpRight size={17} /></ActionIcon></Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
    </Table.ScrollContainer> : <div className="no-chart">No runs match these filters.</div>}
  </Paper>;
}
