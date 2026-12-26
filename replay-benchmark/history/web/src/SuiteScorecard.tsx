import { Alert, Badge, Button, Progress, Table } from "@mantine/core";
import { IconAlertTriangle, IconArrowLeft, IconCheck, IconClock, IconMinus, IconX } from "@tabler/icons-react";
import type { SuiteReport, SuiteSummary } from "../../domain/suite";
import { format, heading, outcomes } from "./presentation";
import { SuiteRunCharts } from "./SuiteComparison";
import { scoreColor, scoreLabel, started, suiteCard, suiteHead, suiteStatus, suiteTable } from "./suite-presentation";
import { suiteIsLive } from "./use-suites";

export function SuiteStatus({ run }: { run: SuiteSummary }) {
  const [label, color] = suiteStatus(run);
  return <Badge variant="light" color={color} className="normal-case">{label}</Badge>;
}

function ScenarioScores({ run }: { run: SuiteReport }) {
  return <>
    <Table.ScrollContainer minWidth={610}><Table className={suiteTable} horizontalSpacing="md" verticalSpacing="sm" aria-label="Passes and scored attempts by scenario">
      <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>{run.baseline.name}</Table.Th>
        <Table.Th>{run.candidate.name}</Table.Th><Table.Th>Result</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>{run.rows.map(row => {
        const name = run.scenarios.find(scenario => scenario.id === row.id)?.name ?? row.id;
        const graderError = row.attempts.some(attempt => attempt.outcome === "grader_error");
        const delta = row.qualityDeltaPoints;
        const label = graderError ? "Grader error" : delta !== null ? delta < 0 ? "Regressed" : delta > 0 ? "Improved" : "No change"
          : suiteIsLive(run.status) && row.attempts.length < run.perProfile * 2 ? "Pending" : "Incomplete";
        return <Table.Tr key={row.id}><Table.Th scope="row">{name}</Table.Th>
          {(["baseline", "candidate"] as const).map(role => {
            const score = row.profiles.find(item => item.role === role);
            return <Table.Td key={role}>{score?.scored ? `${score.passed} / ${score.scored}` : "—"}</Table.Td>;
          })}
          <Table.Td><Badge variant="light" className="normal-case" color={graderError ? "yellow" : delta === null ? "gray" : delta < 0 ? "red" : "teal"}>{label}</Badge></Table.Td>
        </Table.Tr>;
      })}</Table.Tbody>
    </Table></Table.ScrollContainer>
    <small className="text-muted">Passes / scored attempts</small>
  </>;
}

export function SuiteProgress({ run, busy, cancel, review, view }: {
  run: SuiteReport; busy: boolean; cancel: () => void; review: () => void; view: (id: string) => void;
}) {
  const live = suiteIsLive(run.status);
  const next = run.schedule[run.rows.reduce((total, row) => total + row.attempts.length, 0)];
  const scenario = run.scenarios.find(item => item.id === next?.scenario);
  return <div className="grid gap-3">
    <section className={suiteCard} aria-label="Suite progress">
      <div className={suiteHead}><h2 className={heading}>Benchmark suite</h2>
        {live ? <Button variant="light" color="gray" loading={busy || run.status === "cancelling"} onClick={cancel}>Cancel suite</Button>
          : <div className="flex flex-wrap gap-2"><Button variant="subtle" onClick={review}>Review plan</Button>
            <Button onClick={() => view(run.id)}>View scorecard</Button></div>}
      </div>
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <SuiteStatus run={run} /><strong>{run.finished} / {run.total} finished</strong>
        {run.status === "running" && next && scenario && <span className="text-muted">{scenario.name}, {run[next.role].name}, round {next.round}</span>}
        {run.status === "cancelling" && <span className="text-muted">Stopping the active attempt and skipping queued work.</span>}
      </div>
      {live && <Progress aria-label="Suite completion" value={run.total ? 100 * run.finished / run.total : 0} size="sm" />}
    </section>
    {live && <section className={suiteCard}><h2 className={heading}>Scenario scores so far</h2><ScenarioScores run={run} /></section>}
  </div>;
}

const roles = ["baseline", "candidate"] as const;
const tokenFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function AttemptMark({ outcome }: { outcome?: SuiteReport["rows"][number]["attempts"][number]["outcome"] }) {
  const label = outcome ? outcomes[outcome].label : "Not started";
  const [Icon, tint] = outcome === "passed" ? [IconCheck, "bg-emerald-50 text-emerald-800"]
    : outcome === "agent_timeout" ? [IconClock, "bg-amber-50 text-amber-800"]
    : outcome === "grader_error" || outcome === "runner_error" ? [IconAlertTriangle, "bg-violet-50 text-violet-800"]
    : !outcome || outcome === "cancelled" ? [IconMinus, "bg-slate-100 text-slate-600"] : [IconX, "bg-rose-50 text-rose-800"];
  return <span role="img" title={label} aria-label={label} className={`inline-grid size-6 place-items-center rounded ${tint}`}><Icon aria-hidden="true" size={15} /></span>;
}

function AttemptGrid({ run }: { run: SuiteReport }) {
  const rounds = Array.from({ length: run.perProfile }, (_, index) => index + 1);
  return <section className={suiteCard} aria-label="Attempts by round">
    <div className={suiteHead}><h2 className={heading}>Attempts by round</h2>
      <div className="flex flex-wrap gap-2 text-xs text-muted">
        {(["passed", "checks_failed", "agent_timeout", "grader_error"] as const).map(outcome => <span className="inline-flex items-center gap-1" key={outcome}>
          <AttemptMark outcome={outcome} />{outcomes[outcome].label}</span>)}
      </div>
    </div>
    <Table.ScrollContainer minWidth={310 + 120 * run.perProfile}><Table className={suiteTable} aria-label="Attempt outcome by scenario, profile and round">
      <Table.Thead><Table.Tr><Table.Th scope="col" rowSpan={2}>Scenario</Table.Th>{roles.map(role =>
        <Table.Th ta="center" key={role} scope="colgroup" colSpan={run.perProfile}>{run[role].name}</Table.Th>)}</Table.Tr>
        <Table.Tr>{roles.flatMap(role => rounds.map(round => <Table.Th ta="center" scope="col" key={`${role}-${round}`}>Round {round}</Table.Th>))}</Table.Tr>
      </Table.Thead>
      <Table.Tbody>{run.rows.map(row => <Table.Tr key={row.id}>
        <Table.Th scope="row">{run.scenarios.find(scenario => scenario.id === row.id)?.name ?? row.id}</Table.Th>
        {roles.flatMap(role => rounds.map(round => <Table.Td ta="center" key={`${role}-${round}`}>
          <AttemptMark outcome={row.attempts.find(attempt => attempt.role === role && attempt.round === round)?.outcome} />
        </Table.Td>))}
      </Table.Tr>)}</Table.Tbody>
    </Table></Table.ScrollContainer>
  </section>;
}

function Efficiency({ run }: { run: SuiteReport }) {
  return <details className="border-t border-line pt-2 text-sm">
    <summary className="cursor-pointer font-semibold">Efficiency measurements</summary>
    <p className="my-2 text-muted">Medians include measured attempts only. Missing measurements are marked unavailable.</p>
    <Table.ScrollContainer minWidth={570}><Table className={suiteTable} aria-label="Agent time, prompt tokens and cost per pass by scenario">
      <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>{run.baseline.name}</Table.Th><Table.Th>{run.candidate.name}</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>{run.rows.map(row => <Table.Tr key={row.id}>
        <Table.Th scope="row">{run.scenarios.find(scenario => scenario.id === row.id)?.name ?? row.id}</Table.Th>
        {(["baseline", "candidate"] as const).map(role => {
          const score = row.profiles.find(item => item.role === role);
          const time = score?.medianAgentMs == null ? "Time unavailable" : `${format("elapsedMs", score.medianAgentMs)} (${score.wallSamples} measured)`;
          const cost = score?.costPerPassUsd == null ? "Cost per pass unavailable" : `${format("estimatedCostUsd", score.costPerPassUsd)} per pass`;
          const tokens = row.promptTokens[role];
          const tokenLabel = tokens.median === null ? "Prompt tokens unavailable" : `${tokenFormat.format(tokens.median)} prompt tokens (${tokens.samples} measured)`;
          return <Table.Td key={role}>{time}<br />{tokenLabel}<br />{cost}</Table.Td>;
        })}
      </Table.Tr>)}</Table.Tbody>
    </Table></Table.ScrollContainer>
  </details>;
}

export function SuiteScorecard({ run, back }: { run: SuiteReport; back: () => void }) {
  const exceptions = run.rows.flatMap(row => row.attempts.filter(attempt => attempt.outcome !== "passed")
    .map(attempt => ({ ...attempt, scenario: run.scenarios.find(scenario => scenario.id === row.id)?.name ?? row.id })));
  const delta = run.qualityDeltaPoints;
  return <div className="grid gap-3">
    <div><Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={back}>Back to suite results</Button></div>
    <section className={suiteCard} aria-label="Suite scorecard">
      <div className={suiteHead}><h2 className={heading}>Benchmark suite scorecard</h2>
        {delta !== null && <Badge className="normal-case" variant="light" color={scoreColor(delta)}>{scoreLabel(delta)} pass rate</Badge>}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm"><SuiteStatus run={run} />
        <time dateTime={run.startedAt}>{started(run)}</time><span className="text-muted">{run.finished} / {run.total} finished</span></div>
      {delta === null && <Alert color={run.graderErrors ? "yellow" : "gray"} icon={<IconAlertTriangle size={17} />}>
        {run.status === "cancelled" ? "Run cancelled; completed attempts were kept." : run.status === "interrupted" ? "Execution is no longer tracked by this dashboard. Showing saved attempts."
          : run.status === "error" ? "The suite stopped early; remaining attempts were not started."
          : run.graderErrors ? "One or more graders did not complete." : "Not every scenario was scored."} No overall score.
      </Alert>}
    </section>
    <SuiteRunCharts run={run} />
    <AttemptGrid run={run} />
    <details className={suiteCard}>
      <summary className="cursor-pointer font-semibold">Exact scenario values</summary>
      <ScenarioScores run={run} />
      {run.status === "complete" && <Efficiency run={run} />}
      {exceptions.length > 0 && <details className="border-t border-line pt-2 text-sm">
        <summary className="cursor-pointer font-semibold">Attempt exceptions ({exceptions.length})</summary>
        <ul className="mt-2 list-disc space-y-2 pl-5">{exceptions.map(item => <li key={item.runId}>
          <strong>{item.scenario}</strong>, {run[item.role].name}, round {item.round}: {outcomes[item.outcome].label}
          {item.checks.filter(check => check.outcome !== "passed").map(check => <span className="block text-muted" key={check.id}>{check.id}: {check.outcome}</span>)}
        </li>)}</ul>
      </details>}
    </details>
  </div>;
}
