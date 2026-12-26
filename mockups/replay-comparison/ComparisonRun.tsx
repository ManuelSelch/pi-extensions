import { useState } from "react";
import { Alert, Badge, Button, Progress } from "@mantine/core";
import { IconAlertTriangle, IconPlayerStop, IconRepeat } from "@tabler/icons-react";
import { changedInputs, type Comparison, type Outcome } from "./sample";

const colors: Record<Outcome, string> = { Passed: "teal", "Task failed": "red", "Runner error": "orange", "Grader error": "grape" };

export function ComparisonRun({ comparison, cancel, rerun, review }: {
  comparison: Comparison;
  cancel: () => void;
  rerun: () => void;
  review: () => void;
}) {
  const [blocked, setBlocked] = useState(false);
  const { snapshot, attempts, status } = comparison;
  const total = snapshot.perProfile * 2;
  const activeRole = attempts.length % 2 === 0 ? "baseline" : "candidate";
  const activeRound = Math.floor(attempts.length / 2) + 1;
  const active = status === "running";
  const cancelled = status === "cancelled";
  const changes = blocked ? changedInputs(snapshot) : [];

  return <section className="comparison-run" aria-labelledby="comparison-heading">
    <div className="result-heading">
      <div>
        <h2 id="comparison-heading">{snapshot.scenario.name}</h2>
        <p>{snapshot.perProfile === 1 ? "Quick check" : "Repeat"} <span className="result-divider" /> {total} planned attempts</p>
      </div>
      {active ? <Button color="red" variant="light" leftSection={<IconPlayerStop size={16} />} onClick={cancel}>Cancel</Button>
        : <Button variant="light" leftSection={<IconRepeat size={16} />} onClick={() => {
          if (changedInputs(snapshot).length) setBlocked(true);
          else rerun();
        }}>Run again</Button>}
    </div>
    {changes.length > 0 && <Alert color="orange" icon={<IconAlertTriangle size={18} />} title="Saved profile changed. No attempts started." data-element="rerun-drift">
      <ul className="changes-list">
        {changes.map(change => <li key={change.field}>{change.name} {change.field}: <strong>{change.before} → {change.after}</strong></li>)}
      </ul>
      <Button size="xs" variant="light" color="orange" onClick={review}>Review current profiles</Button>
    </Alert>}
    <div className="panel run-progress" data-element="comparison-progress">
      <div className="progress-line" role="status">
        <Badge variant="light" color={active ? "blue" : cancelled ? "gray" : "teal"}>
          {active ? "Running" : cancelled ? "Cancelled" : "Complete"}
        </Badge>
        <strong>{attempts.length} of {total} attempts finished</strong>
      </div>
      {active && <Progress aria-label="Comparison progress" value={100 * attempts.length / total} size="sm" />}
      {active && <p>Running {snapshot[activeRole].name}, attempt {activeRound} of {snapshot.perProfile}</p>}
      {cancelled && <p>Finished attempts were kept. The active attempt was cancelled.</p>}
    </div>
    <div className="two-columns" data-element="side-by-side-outcomes">
      {(["baseline", "candidate"] as const).map(role => {
        const profile = snapshot[role];
        const done = attempts.filter(item => item.role === role);
        const passed = done.filter(item => item.outcome === "Passed").length;
        return <section className="panel result-column" key={role} aria-label={role === "baseline" ? "Baseline outcome" : "Candidate outcome"}>
          <div className="column-heading">
            <div><small><i className={`profile-mark ${role}`} />{role === "baseline" ? "Baseline" : "Candidate"}</small><h3>{profile.name}</h3></div>
            <Badge variant="light" color="gray">{passed} / {snapshot.perProfile} passed</Badge>
          </div>
          <ol className="attempt-list">
            {Array.from({ length: snapshot.perProfile }, (_, i) => {
              const item = done.find(value => value.round === i + 1);
              const current = role === activeRole && i + 1 === activeRound;
              const outcome = item?.outcome ?? (current && active ? "Running" : current && cancelled ? "Cancelled" : active ? "Queued" : "Not started");
              return <li key={i}>
                <span>Attempt {i + 1}</span><Badge variant="light" color={item ? colors[item.outcome] : outcome === "Running" ? "blue" : "gray"}>{outcome === "Task failed" ? "Failed" : outcome}</Badge>
                {item && <small>{item.detail}</small>}
              </li>;
            })}
          </ol>
        </section>;
      })}
    </div>
    <details className="panel snapshot" data-element="saved-configuration">
      <summary>Saved configuration <span>Comparison #{comparison.id}</span></summary>
      <dl>
        <div><dt>Scenario</dt><dd>{snapshot.scenario.name} {snapshot.scenario.revision}, {snapshot.scenario.condition.toLowerCase()}</dd></div>
        <div><dt>Baseline</dt><dd>{snapshot.baseline.name} {snapshot.baseline.revision}: {snapshot.baseline.model}, {snapshot.baseline.policy.toLowerCase()}</dd></div>
        <div><dt>Candidate</dt><dd>{snapshot.candidate.name} {snapshot.candidate.revision}: {snapshot.candidate.model}, {snapshot.candidate.policy.toLowerCase()}</dd></div>
        <div><dt>Attempts</dt><dd>{snapshot.perProfile} per profile, alternating baseline and candidate</dd></div>
      </dl>
    </details>
  </section>;
}
