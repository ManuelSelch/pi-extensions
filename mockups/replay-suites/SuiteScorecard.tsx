import { Alert, Badge, Button, Progress, Table } from "@mantine/core";
import { IconAlertTriangle, IconArrowLeft } from "@tabler/icons-react";
import { cases, profileNames, qualitySummary, result, runDate, runStatus, schedule, type Role, type Run } from "./sample";

function profileScore(run: Run, caseId: string, role: Role) {
  const relevant = schedule.slice(0, run.count).flatMap((step, index) =>
    step.scenario.id === caseId && step.role === role ? [result(index, run.incomplete)] : []);
  return {
    passed: relevant.filter(outcome => outcome === "Passed").length,
    scored: relevant.filter(outcome => outcome !== "Grader error").length,
    graderError: relevant.includes("Grader error"),
  };
}

export function RunStatus({ run }: { run: Run }) {
  const { label, color } = runStatus(run);
  return <Badge variant="light" color={color}>{label}</Badge>;
}

export function SuiteProgress({ run, cancel, review, openScorecard }: {
  run: Run;
  cancel: () => void;
  review: () => void;
  openScorecard: () => void;
}) {
  const next = run.status === "running" ? schedule[run.count] : undefined;
  return <div className="suite-stack">
    <section className="panel suite-card" data-element="suite-progress">
      <div className="suite-heading">
        <h2>Replay pilot</h2>
        {next ? <Button variant="light" color="gray" onClick={cancel}>Cancel suite</Button>
          : <div className="suite-actions">
            <Button variant="subtle" onClick={review}>Review plan</Button>
            <Button onClick={openScorecard}>View scorecard</Button>
          </div>}
      </div>
      <div className="suite-progress-line" aria-live="polite">
        <RunStatus run={run} />
        <strong>{run.count} / {schedule.length} finished</strong>
        {next && <span>{next.scenario.name}, {profileNames[next.role]}, round {next.round}</span>}
      </div>
      {next && <Progress aria-label="Suite completion" value={100 * run.count / schedule.length} size="sm" />}
    </section>
    {next && <section className="panel suite-card" data-element="live-scenario-scores"><h2>Scenario scores so far</h2><ScenarioScores run={run} /></section>}
  </div>;
}

function ScenarioScores({ run }: { run: Run }) {
  return <>

      <Table.ScrollContainer minWidth={680}>
        <Table horizontalSpacing="md" verticalSpacing="sm" aria-label="Passes and scored attempts by scenario">
          <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>Stock Pi</Table.Th><Table.Th>Pi with Palimpsest</Table.Th><Table.Th>Result</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{cases.map(scenario => {
            const baseline = profileScore(run, scenario.id, "baseline");
            const candidate = profileScore(run, scenario.id, "candidate");
            const complete = baseline.scored === 3 && candidate.scored === 3;
            const regressed = complete && candidate.passed < baseline.passed;
            const blocked = baseline.graderError || candidate.graderError;
            return <Table.Tr key={scenario.id}><Table.Th scope="row">{scenario.name}</Table.Th>
              <Table.Td>{baseline.scored ? `${baseline.passed} / ${baseline.scored}` : "—"}</Table.Td>
              <Table.Td>{candidate.scored ? `${candidate.passed} / ${candidate.scored}` : "—"}</Table.Td>
              <Table.Td><Badge size="sm" variant="light" color={blocked ? "yellow" : regressed ? "red" : complete ? "teal" : "gray"}>
                {blocked ? "Grader error" : regressed ? "Regressed" : complete ? "No change" : run.status === "cancelled" ? "Not finished" : "Pending"}
              </Badge></Table.Td>
            </Table.Tr>;
          })}</Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <small className="suite-caption">Passes / scored attempts</small>
  </>;
}

export function SuiteScorecard({ run, back }: { run: Run; back: () => void }) {
  const exceptions = schedule.slice(0, run.count).flatMap((step, index) => {
    const outcome = result(index, run.incomplete);
    return outcome === "Passed" ? [] : [{ ...step, outcome }];
  });
  return <div className="suite-stack">
    <div><Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={back}>All suite runs</Button></div>
    <section className="panel suite-card" data-element="suite-scorecard">
      <div className="suite-heading">
        <h2>Replay pilot scorecard</h2>
        {run.status === "complete" && !run.incomplete && <Badge variant="light" color="red">{qualitySummary}</Badge>}
      </div>
      <div className="suite-progress-line">
        <RunStatus run={run} />
        <time dateTime={run.startedAt}>{runDate(run)}</time>
        <span>{run.count} / {schedule.length} finished</span>
      </div>
      {run.incomplete && <Alert color="yellow" icon={<IconAlertTriangle size={17} />}>
        ASM-29’s grader did not complete. No overall score.
      </Alert>}
      {run.status === "cancelled" && <Alert color="gray">Only finished attempts are shown. No overall score.</Alert>}
      <ScenarioScores run={run} />
      {exceptions.length > 0 && <details className="suite-order" data-element="suite-attempt-exceptions">
        <summary>Attempt exceptions ({exceptions.length})</summary>
        <ul>{exceptions.map(({ scenario, role, round, outcome }) => <li key={`${scenario.id}-${role}-${round}`}>
          {scenario.name}, {profileNames[role]}, round {round}: {outcome}
        </li>)}</ul>
      </details>}
      {run.status === "complete" && <details className="suite-order" data-element="suite-efficiency">
        <summary>Agent time and cost per pass</summary>
        <Table.ScrollContainer minWidth={570}><Table aria-label="Agent time and cost per pass by scenario">
          <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>Stock Pi</Table.Th><Table.Th>Pi with Palimpsest</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            <Table.Tr><Table.Th scope="row">EXT-1: Opt-in workflow</Table.Th><Table.Td>41 s, $0.08</Table.Td><Table.Td>43 s, $0.09</Table.Td></Table.Tr>
            <Table.Tr><Table.Th scope="row">ASM-29: Pickup slip</Table.Th><Table.Td>4m 20s, $0.48</Table.Td><Table.Td>{run.incomplete ? "—" : "4m 10s, $0.45"}</Table.Td></Table.Tr>
            <Table.Tr><Table.Th scope="row">Dispatch: Long context</Table.Th><Table.Td>2m 54s, $1.37</Table.Td><Table.Td>2m 11s, $1.25</Table.Td></Table.Tr>
          </Table.Tbody>
        </Table></Table.ScrollContainer>
      </details>}
    </section>
  </div>;
}
