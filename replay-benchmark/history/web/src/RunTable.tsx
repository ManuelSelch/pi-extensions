import { ActionIcon, Badge, Table } from "@mantine/core";
import { IconArrowUpRight, IconHistory } from "@tabler/icons-react";
import type { Run } from "../../domain/run";
import { format, heading, keys, metrics, outcomes, panel, seriesColor, timestamp } from "./presentation";

export function RunStatus({ run }: { run: Run }) {
  const { label, tone } = outcomes[run.outcome];
  return <Badge radius="sm" variant="light" color={tone} className="normal-case tracking-normal">{label}</Badge>;
}

export function RunTable({ runs, colorProfiles, showScenario, selectRun }: {
  runs: Run[]; colorProfiles: string[]; showScenario: boolean; selectRun: (id: string) => void;
}) {
  return <section className={`${panel} overflow-hidden`} aria-labelledby="history-title">
    <div className="flex items-center justify-between px-4 py-3.5">
      <h2 className={`${heading} flex items-center gap-2`} id="history-title"><IconHistory size={17} className="text-muted" />Run history</h2>
      <span className="text-xs text-muted">{runs.length} {runs.length === 1 ? "attempt" : "attempts"}</span>
    </div>
    {runs.length ? <Table.ScrollContainer minWidth={showScenario ? 880 : 720}>
      <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover className="text-sm">
        <Table.Thead className="bg-canvas text-xs text-muted"><Table.Tr>
          <Table.Th>Run</Table.Th>{showScenario && <Table.Th>Scenario</Table.Th>}<Table.Th>Profile ID</Table.Th><Table.Th>Result</Table.Th>
          {keys.map(key => <Table.Th key={key} className="text-right">{metrics[key].label}</Table.Th>)}
          <Table.Th><span className="sr-only">Details</span></Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>{runs.map((run, index) => {
          const attempt = runs.length - index;
          return <Table.Tr key={run.id}>
            <Table.Td className="whitespace-nowrap"><button className="cursor-pointer rounded border-0 bg-transparent p-0 font-semibold text-accent hover:underline"
              onClick={() => selectRun(run.id)} aria-label={`Open run ${attempt}`}>#{attempt}</button>
              <time className="ml-2 text-xs text-muted" dateTime={run.recordedAt}>{timestamp(run)}</time>
            </Table.Td>
            {showScenario && <Table.Td>{run.scenario}</Table.Td>}
            <Table.Td className="whitespace-nowrap"><span aria-hidden className="mr-2 inline-block size-2 rounded-full"
              style={{ backgroundColor: seriesColor(colorProfiles.indexOf(run.profile)) }} />{run.profile}</Table.Td>
            <Table.Td className="whitespace-nowrap"><RunStatus run={run} /></Table.Td>
            {keys.map(key => <Table.Td key={key} className="whitespace-nowrap text-right tabular-nums">{format(key, run[key])}</Table.Td>)}
            <Table.Td><ActionIcon aria-label={`Open details for run ${attempt}`} onClick={() => selectRun(run.id)} color="gray" variant="subtle">
              <IconArrowUpRight size={17} />
            </ActionIcon></Table.Td>
          </Table.Tr>;
        })}</Table.Tbody>
      </Table>
    </Table.ScrollContainer> : <p className="grid min-h-26 place-items-center text-sm text-muted">No saved runs match these filters.</p>}
  </section>;
}
