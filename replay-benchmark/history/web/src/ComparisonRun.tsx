import { Badge, Button, Progress } from "@mantine/core";
import { IconPlayerStop, IconRepeat } from "@tabler/icons-react";
import type { Attempt, Comparison } from "../../domain/comparison";
import { format } from "./presentation";
import styles from "./comparison.module.css";

const verdicts: Record<Attempt["outcome"], [string, string]> = {
  passed: ["Passed", "teal"], task_failed: ["Task failed", "red"], runner_error: ["Runner error", "orange"],
  grader_error: ["Grader error", "grape"], cancelled: ["Cancelled", "gray"],
};
export const statusLabels: Record<Comparison["status"], string> = {
  running: "Running", cancelling: "Cancelling", complete: "Complete", cancelled: "Cancelled", interrupted: "Interrupted", error: "Stopped",
};
export const isLive = (status: Comparison["status"]) => status === "running" || status === "cancelling";

export function ComparisonRun({ comparison, cancel, rerun, busy, anotherLive }: {
  comparison: Comparison; cancel: () => void; rerun: () => void; busy: boolean; anotherLive: boolean;
}) {
  const { attempts, status, active, scenario, perProfile, id } = comparison;
  const total = perProfile * 2;
  const live = isLive(status);
  const finished = attempts.filter(item => item.outcome !== "cancelled").length;
  return <section className={styles.stack} aria-labelledby="comparison-heading">
    <div className={styles.resultHeading}>
      <div>
        <h2 id="comparison-heading">{scenario.name}</h2>
        <p>{perProfile === 1 ? "Quick check" : "Repeat"} <span className={styles.divider} /> {total} planned attempts</p>
      </div>
      {live ? <Button color="red" variant="light" leftSection={<IconPlayerStop size={16} />} loading={busy || status === "cancelling"} onClick={cancel}>Cancel</Button>
        : <Button variant="light" leftSection={<IconRepeat size={16} />} loading={busy} disabled={anotherLive} onClick={rerun}>Run again</Button>}
    </div>
    <div className={styles.progress}>
      <div className={styles.progressLine} role="status">
        <Badge variant="light" color={live ? "blue" : status === "complete" ? "teal" : "gray"}>{statusLabels[status]}</Badge>
        <strong>{finished} of {total} attempts finished</strong>
      </div>
      {live && <Progress aria-label="Comparison progress" value={100 * finished / total} size="sm" />}
      {status === "running" && active && <p>Running {comparison[active.role].name}, attempt {active.round} of {perProfile}</p>}
      {status === "cancelling" && <p>Stopping the active attempt. Queued attempts won’t start.</p>}
      {status === "cancelled" && <p>Finished attempts were kept.</p>}
      {status === "interrupted" && <p>Dashboard stopped before the comparison finished. Saved attempts are shown.</p>}
      {status === "error" && <p>Remaining attempts were not started.</p>}
    </div>
    <div className={styles.columns}>
      {(["baseline", "candidate"] as const).map(role => {
        const profile = comparison[role];
        const done = attempts.filter(item => item.role === role);
        const passed = done.filter(item => item.outcome === "passed").length;
        const label = role === "baseline" ? "Baseline" : "Candidate";
        return <section className={styles.resultColumn} key={role} aria-label={`${label} outcome`}>
          <div className={styles.columnHeading}>
            <div><small>{label}</small><h3>{profile.name}</h3></div>
            <Badge variant="light" color="gray">{passed} / {perProfile} passed</Badge>
          </div>
          <ol className={styles.attempts}>
            {Array.from({ length: perProfile }, (_, index) => {
              const round = index + 1;
              const item = done.find(value => value.round === round);
              const current = role === active?.role && round === active.round && live;
              const [text, color] = item ? verdicts[item.outcome]
                : current ? [statusLabels[status], "blue"] : [live ? "Queued" : "Not started", "gray"];
              return <li key={round}>
                <span>Attempt {round}</span><Badge variant="light" color={color}>{text}</Badge>
                {item && <small>{item.detail}</small>}
                {item?.outcome === "passed" && <dl className={styles.metrics}>
                  <div><dt>Wall time</dt><dd>{format("elapsedMs", item.elapsedMs)}</dd></div>
                  <div><dt>Est. cost</dt><dd>{format("estimatedCostUsd", item.estimatedCostUsd)}</dd></div>
                  <div><dt>Prompt tokens</dt><dd>{format("totalPromptTokens", item.totalPromptTokens)}</dd></div>
                </dl>}
              </li>;
            })}
          </ol>
        </section>;
      })}
    </div>
    <details className={styles.snapshot}>
      <summary>Saved configuration <span>{id.slice(0, 8)}</span></summary>
      <dl>
        <div><dt>Scenario</dt><dd>{scenario.name}, {scenario.condition.toLowerCase()} ({scenario.revision.slice(0, 8)})</dd></div>
        {(["baseline", "candidate"] as const).map(role => <div key={role}>
          <dt className="capitalize">{role}</dt>
          <dd>{comparison[role].name} ({comparison[role].revision.slice(0, 8)}): {Object.entries(comparison[role].settings).map(([key, value]) => `${key}: ${value}`).join(", ")}</dd>
        </div>)}
        <div><dt>Attempts</dt><dd>{perProfile} per profile, alternating baseline and candidate</dd></div>
      </dl>
    </details>
  </section>;
}
