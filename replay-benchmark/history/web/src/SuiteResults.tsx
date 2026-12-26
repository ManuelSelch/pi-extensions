import { useEffect, useState } from "react";
import { Alert, Button, Table } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import type { SuiteReport, SuiteSummary } from "../../domain/suite";
import { heading } from "./presentation";
import { suiteApi } from "./suite-api";
import { SuiteScorecard, SuiteStatus } from "./SuiteScorecard";
import { SuiteComparison } from "./SuiteComparison";
import { scoreLabel, started, suiteCard, suiteHead, suiteTable } from "./suite-presentation";
import { suiteIsLive } from "./use-suites";

export function SuiteResults({ runs, unavailable, open, review, refresh }: {
  runs?: SuiteSummary[]; unavailable: boolean; open: (id: string) => void; review: () => void; refresh: () => void;
}) {
  const saved = runs?.filter(run => !suiteIsLive(run.status));
  if (unavailable) return <Alert color="orange" title="Couldn’t load suite results."><Button variant="light" onClick={refresh}>Try again</Button></Alert>;
  if (!saved) return <p role="status" className="text-muted">Loading suite results…</p>;
  if (!saved.length) return <section className={suiteCard}>
    <div className={suiteHead}><h2 className={heading}>No suite runs yet</h2><Button variant="light" onClick={review}>Go to Run suite</Button></div>
    <p className="text-sm text-muted">Results appear here after a suite run ends.</p>
  </section>;
  return <div className="grid gap-3"><SuiteComparison runs={saved} /><section className={suiteCard} aria-label="Saved suite runs">
    <h2 className={heading}>Saved runs</h2>
    <Table.ScrollContainer minWidth={700}><Table className={suiteTable} horizontalSpacing="md" verticalSpacing="sm" aria-label="Suite runs, newest first">
      <Table.Thead><Table.Tr><Table.Th>Started</Table.Th><Table.Th>Profiles</Table.Th><Table.Th>Status</Table.Th>
        <Table.Th>Pass-rate change</Table.Th><Table.Th aria-label="Scorecard" /></Table.Tr></Table.Thead>
      <Table.Tbody>{saved.map(run => <Table.Tr key={run.id}>
        <Table.Th scope="row"><time dateTime={run.startedAt}>{started(run)}</time></Table.Th>
        <Table.Td>{run.baseline.name} vs {run.candidate.name}</Table.Td><Table.Td><SuiteStatus run={run} /></Table.Td>
        <Table.Td>{run.qualityDeltaPoints !== null ? scoreLabel(run.qualityDeltaPoints)
          : run.graderErrors ? "Grader error" : `${run.finished} of ${run.total} finished`}</Table.Td>
        <Table.Td><Button variant="subtle" size="compact-sm" rightSection={<IconChevronRight size={14} />}
          aria-label={`View scorecard for ${started(run)}`} onClick={() => open(run.id)}>View scorecard</Button></Table.Td>
      </Table.Tr>)}</Table.Tbody>
    </Table></Table.ScrollContainer>
  </section></div>;
}

export function SavedSuiteScorecard({ id, back }: { id: string; back: () => void }) {
  const [report, setReport] = useState<SuiteReport>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    suiteApi.get(id, controller.signal).then(result => {
      if (!controller.signal.aborted) setReport(result);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [id]);
  if (report) return <SuiteScorecard run={report} back={back} />;
  return <div className="grid gap-3">
    <div><Button variant="subtle" onClick={back}>All suite runs</Button></div>
    {error ? <Alert color="orange">Couldn’t load this scorecard.</Alert> : <p role="status" className="text-muted">Loading scorecard…</p>}
  </div>;
}
