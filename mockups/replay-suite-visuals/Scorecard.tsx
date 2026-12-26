import { useState } from "react";
import { Alert, Badge, Button, SegmentedControl, Table } from "@mantine/core";
import { IconAlertTriangle, IconArrowLeft, IconCheck, IconClock, IconX } from "@tabler/icons-react";
import { delta, metricValue, points, profileName, quality, roles, runDate, runDelta, scenarios, type Metric, type Outcome, type Run } from "./data";
import { RunStatus } from "./Results";

function Profiles({ run }: { run: Run }) {
  return <div className="viz-profiles" aria-label="Profile colors">
    {roles.map(role => <span className="viz-legend" key={role}><i className={`viz-dot ${role}`} />{profileName(run, role)}</span>)}
  </div>;
}

function Quality({ run }: { run: Run }) {
  return <section className="panel viz-card" data-element="scenario-quality-chart">
    <div className="viz-head"><div><h2>Passes by scenario</h2><p>Passed / scored attempts</p></div></div>
    <div className="viz-comparison">
      {scenarios.map(scenario => {
        const row = run.rows[scenario.id];
        const change = delta(row);
        return <div className="viz-scenario" key={scenario.id}>
          <div className="viz-scenario-heading"><h3>{scenario.name}</h3>
            <Badge variant="light" color={change === null ? "yellow" : change < 0 ? "red" : change > 0 ? "teal" : "gray"}>
              {change === null ? "Incomplete" : points(change)}</Badge></div>
          {roles.map(role => {
            const score = quality(row, role);
            const unscored = score.total - score.scored;
            return <div key={role} className="viz-bar-row" aria-label={`${profileName(run, role)}: ${score.passed} of ${score.scored} scored attempts passed${unscored ? `, ${unscored} unscored` : ""}`}>
              <div aria-hidden="true" className="viz-track">
                <span className={`viz-fill ${role}`} style={{ width: `${100 * score.passed / score.total}%` }} />
                {unscored > 0 && <span className="viz-unscored" style={{ width: `${100 * unscored / score.total}%` }} />}
              </div><span className="viz-bar-value">{score.passed} / {score.scored}{unscored > 0 && <small>{unscored} unscored</small>}</span>
            </div>;
          })}
        </div>;
      })}
    </div>
    <p className="viz-footnote">Bar length represents passed attempts out of all planned attempts. Stripes mark unscored attempts.</p>
  </section>;
}

function Efficiency({ run }: { run: Run }) {
  const [metric, setMetric] = useState<Metric>("time");
  const values = scenarios.flatMap(({ id }) => roles.flatMap(role => run.rows[id][role][metric] ?? []));
  const max = Math.max(0, ...values);
  return <section className="panel viz-card" data-element="efficiency-chart">
    <div className="viz-head"><div><h2>Efficiency by scenario</h2><p>Lower is better. Bars share one scale.</p></div>
      <SegmentedControl aria-label="Efficiency metric" size="xs" value={metric} onChange={value => setMetric(value as Metric)}
        data={[{ label: "Agent time", value: "time" }, { label: "Tokens", value: "tokens" }, { label: "Cost per pass", value: "cost" }]} /></div>
    <div className="viz-comparison">
      {scenarios.map(scenario => <div className="viz-scenario" key={scenario.id}>
        <div className="viz-scenario-heading"><h3>{scenario.name}</h3></div>
        {roles.map(role => {
          const profile = run.rows[scenario.id][role];
          const value = profile[metric];
          const label = metricValue(value, metric);
          return <div key={role} className="viz-bar-row" aria-label={`${profileName(run, role)}: ${label}`}>
            <div aria-hidden="true" className={value === null ? "viz-track viz-missing" : "viz-track"}>
              {value !== null && <span className={`viz-fill ${role}`} style={{ width: `${max ? 100 * value / max : 0}%` }} />}
            </div><span className={value === null ? "viz-bar-value viz-muted" : "viz-bar-value"}>{label}</span>
          </div>;
        })}
      </div>)}
    </div>
    <p className="viz-footnote">{metric === "time" ? "Median observed agent time. See exact values for sample counts." : metric === "tokens" ? "Median total prompt tokens per attempt, including cached input." : "Estimated cost divided by passes; unavailable if cost reporting was incomplete or no attempt passed."}</p>
  </section>;
}

const verdicts = {
  passed: { label: "Passed", Icon: IconCheck }, failed: { label: "Failed", Icon: IconX },
  timeout: { label: "Timed out", Icon: IconClock }, grader: { label: "Grader error", Icon: IconAlertTriangle },
};
function Verdict({ outcome }: { outcome: Outcome }) {
  const { Icon, label } = verdicts[outcome];
  return <span className={`viz-attempt ${outcome}`} title={label} role="img" aria-label={label}><Icon size={15} stroke={2.2} aria-hidden="true" /></span>;
}

function Attempts({ run }: { run: Run }) {
  return <section className="panel viz-card" data-element="attempt-outcome-grid">
    <div className="viz-head"><h2>Attempts by round</h2>
      <div className="viz-attempt-legend">{(Object.keys(verdicts) as Outcome[]).map(outcome => <span key={outcome}><Verdict outcome={outcome} />{verdicts[outcome].label}</span>)}</div></div>
    <Table.ScrollContainer minWidth={560}><Table className="viz-table viz-attempt-table" horizontalSpacing="md" verticalSpacing="sm" aria-label="Attempt outcomes by scenario and profile">
      <Table.Thead><Table.Tr><Table.Th rowSpan={2}>Scenario</Table.Th>{roles.map(role => <Table.Th scope="colgroup" colSpan={3} key={role}>{profileName(run, role)}</Table.Th>)}</Table.Tr>
        <Table.Tr>{roles.flatMap(role => [1, 2, 3].map(round => <Table.Th scope="col" key={`${role}${round}`}>Round {round}</Table.Th>))}</Table.Tr></Table.Thead>
      <Table.Tbody>{scenarios.map(scenario => <Table.Tr key={scenario.id}><Table.Th scope="row">{scenario.name}</Table.Th>
        {roles.flatMap(role => run.rows[scenario.id][role].outcomes.map((outcome, index) => <Table.Td key={`${role}${index}`}><Verdict outcome={outcome} /></Table.Td>))}
      </Table.Tr>)}</Table.Tbody>
    </Table></Table.ScrollContainer>
  </section>;
}

function ExactValues({ run }: { run: Run }) {
  return <details className="panel viz-card" data-element="exact-scenario-values">
    <summary>Exact scenario values</summary>
    <Table.ScrollContainer minWidth={670}><Table className="viz-table" horizontalSpacing="md" verticalSpacing="sm" aria-label="Exact values and sample counts">
      <Table.Thead><Table.Tr><Table.Th>Scenario</Table.Th><Table.Th>Profile</Table.Th><Table.Th>Passed / scored / planned</Table.Th>
        <Table.Th>Median agent time</Table.Th><Table.Th>Prompt tokens</Table.Th><Table.Th>Est. cost per pass</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>{scenarios.flatMap(scenario => roles.map(role => {
        const row = run.rows[scenario.id], score = quality(row, role), profile = row[role];
        return <Table.Tr key={`${scenario.id}-${role}`}><Table.Th scope="row">{scenario.name}</Table.Th><Table.Td>{profileName(run, role)}</Table.Td>
          <Table.Td>{score.passed} / {score.scored} / {score.total}</Table.Td><Table.Td>{metricValue(profile.time, "time")} ({profile.measured} measured)</Table.Td>
          <Table.Td>{metricValue(profile.tokens, "tokens")}</Table.Td><Table.Td>{metricValue(profile.cost, "cost")}</Table.Td></Table.Tr>;
      }))}</Table.Tbody>
    </Table></Table.ScrollContainer>
  </details>;
}

export function Scorecard({ run, back }: { run: Run; back: () => void }) {
  const change = runDelta(run);
  return <div className="viz-stack">
    <div className="viz-head"><Button variant="subtle" leftSection={<IconArrowLeft size={16} />} onClick={back}>All suite runs</Button><Profiles run={run} /></div>
    <section className="panel viz-card viz-run-banner" data-element="suite-run-summary">
      <div><h2>Benchmark suite scorecard</h2><p><time dateTime={run.date}>{runDate(run)} UTC</time> <span>3 scenarios, 18 attempts</span></p></div>
      <div className="viz-run-status"><RunStatus run={run} />{change !== null && <Badge color={change < 0 ? "red" : change > 0 ? "teal" : "gray"} variant="light">{points(change)} overall</Badge>}</div>
    </section>
    {change === null && <Alert color="yellow" icon={<IconAlertTriangle size={17} />}>A grader did not complete. Scenario results are shown, but there’s no overall score for this run.</Alert>}
    <div className="viz-chart-grid"><Quality run={run} /><Efficiency run={run} /></div>
    <Attempts run={run} />
    <ExactValues run={run} />
  </div>;
}
