import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import type { Scenario, Profile } from "../domain/config.ts";
import { loadProfile, loadScenario } from "../infra/inputs.ts";
import { checkout, execute, git } from "../infra/process.ts";
import { isSettlement, readContextEdits, readMetrics } from "../infra/metrics.ts";

function artifacts(scenario: Scenario, resultsDir: string, label: string) {
  if (!statSync(scenario.repository).isDirectory()) throw new Error("Scenario repository must be a local directory");
  if (process.platform === "win32") throw new Error("Replay requires POSIX process groups; use macOS or Linux");
  const root = resolve(resultsDir);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  return mkdtempSync(join(root, `${scenario.id}-${label}-`));
}

type Grade = Awaited<ReturnType<typeof gradeSubmission>>;

async function gradeSubmission(scenario: Scenario, grading: string, artifactDir: string, patch?: string, signal?: AbortSignal) {
  checkout(grading, scenario.repository, scenario.start);
  if (patch && statSync(patch).size > 0) git(grading, ["apply", "--index", "--", patch]);
  const checks = [];
  for (const check of scenario.checks) {
    const run = await execute(check.command, grading,
      join(artifactDir, `check-${check.id}.stdout.log`), join(artifactDir, `check-${check.id}.stderr.log`), check.timeoutSeconds,
      undefined, { signal },
    );
    signal?.throwIfAborted();
    const outcome = run.timedOut ? "timeout" : run.error || run.signal ? "error"
      : run.exitCode === 0 ? "passed"
      : check.failureExitCode !== undefined && run.exitCode !== check.failureExitCode ? "error" : "failed";
    checks.push({ id: check.id, outcome, ...run });
  }
  const outcome = checks.some(check => check.outcome === "error" || check.outcome === "timeout") ? "grader_error"
    : checks.every(check => check.outcome === "passed") ? "passed" : "checks_failed";
  return { checks, outcome };
}

export async function grade(scenarioFile: string, resultsDir: string, patch?: string) {
  const scenario = loadScenario(scenarioFile);
  const artifactDir = artifacts(scenario, resultsDir, "grade");
  const scratch = mkdtempSync(join(tmpdir(), "pi-grade-"));
  try {
    const result = await gradeSubmission(scenario, join(scratch, "grading"), artifactDir, patch && resolve(patch));
    const report = { scenario: scenario.id, start: scenario.start, artifactDir, ...result };
    writeFileSync(join(artifactDir, "grade.json"), JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    return report;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function replay(scenarioFile: string, profileFile: string, resultsDir: string) {
  return replayResolved({ scenario: loadScenario(scenarioFile), profile: loadProfile(profileFile) }, resultsDir);
}

export async function replayResolved(
  { scenario, profile }: { scenario: Scenario; profile: Profile },
  resultsDir: string,
  { signal }: { signal?: AbortSignal } = {},
) {
  signal?.throwIfAborted();
  const seed = scenario.seedSession;
  if (seed && (!seed.endsWith(".jsonl") || !statSync(seed).isFile())) throw new Error("seedSession must be a Pi session .jsonl file");
  const promptFiles = [scenario.prompt, ...(scenario.followUps ?? [])];
  const prompts = promptFiles.map(file => {
    const prompt = readFileSync(file, "utf8");
    if (!prompt.trim()) throw new Error(`Scenario prompt is empty: ${file}`);
    if (prompt.startsWith("@")) throw new Error(`Scenario prompt must not start with Pi's @file syntax: ${file}`);
    return prompt;
  });
  const multiPrompt = prompts.length > 1;
  const artifactDir = artifacts(scenario, resultsDir, profile.id);
  const scratch = mkdtempSync(join(tmpdir(), "pi-replay-"));
  const work = join(scratch, "agent");
  const events = join(artifactDir, "events.jsonl");
  const sessions = join(artifactDir, "sessions");
  const patch = join(artifactDir, "submission.patch");
  const result = {
    scenario: scenario.id, profile: profile.id, start: scenario.start, artifactDir,
    recordedAt: new Date().toISOString(),
    outcome: "runner_error",
    error: undefined as string | undefined,
    agent: undefined as Awaited<ReturnType<typeof execute>> | undefined,
    usage: undefined as (Awaited<ReturnType<typeof readMetrics>>["usage"] & { contextEdits: number | null }) | undefined,
    phases: undefined as Awaited<ReturnType<typeof readMetrics>>["phases"] | undefined,
    checks: [] as Grade["checks"],
  };

  try {
    checkout(work, scenario.repository, scenario.start);
    const command = profile.command;
    const settledTimes: number[] = [];
    const fork = seed ? ["--fork", seed] : [];
    result.agent = await execute(
      [command[0], ...command.slice(1), "--mode", "json", "--session-dir", sessions, ...fork, "--", ...prompts],
      work, events, join(artifactDir, "agent.stderr.log"), scenario.timeoutSeconds,
      multiPrompt ? (line, elapsedMs) => { if (isSettlement(line)) settledTimes.push(elapsedMs); } : undefined,
      { signal, env: profile.env },
    );
    signal?.throwIfAborted();
    const metrics = await readMetrics(events, multiPrompt ? promptFiles.map(file => basename(file)) : [], settledTimes);
    if (multiPrompt) result.phases = metrics.phases;
    const phasesComplete = !multiPrompt || (metrics.settlements === prompts.length && metrics.phases.every(p => p.status === "completed"));
    const completed = !result.agent.timedOut && !result.agent.error && result.agent.exitCode === 0 && phasesComplete &&
      metrics.invalidRecords === 0 && metrics.settled && metrics.stopReason === "stop";
    const usage = { ...metrics.usage, contextEdits: await readContextEdits(sessions) };
    result.usage = completed ? usage : {
      ...usage, complete: false, estimatedCostUsd: null, totalPromptTokens: null, averagePromptTokensAfterFirst: null,
    };
    if (!completed) {
      result.outcome = result.agent.timedOut ? "agent_timeout" : "agent_failed";
      result.error = result.agent.error ?? (!result.agent.timedOut
        ? `Pi did not finish normally (exit=${result.agent.exitCode}, settlements=${metrics.settlements}/${prompts.length}, stop=${metrics.stopReason}, invalid records=${metrics.invalidRecords})`
        : undefined);
      return result;
    }

    signal?.throwIfAborted();
    // Snapshot the working tree, not the agent's mutable index or its HEAD.
    const indexEnv = { GIT_INDEX_FILE: join(scratch, "submission.index") };
    git(work, ["read-tree", scenario.start], indexEnv);
    git(work, ["add", "-A", "--", "."], indexEnv);
    const fd = openSync(patch, "wx", 0o600);
    try {
      git(work, ["diff", "--cached", "--binary", "--full-index", "--no-ext-diff", "--no-textconv", scenario.start, "--"], indexEnv, fd);
    } finally {
      closeSync(fd);
    }

    return Object.assign(result, await gradeSubmission(scenario, join(scratch, "grading"), artifactDir, patch, signal));
  } catch (error) {
    if (signal?.aborted) {
      result.outcome = "cancelled";
      result.error = "Comparison cancelled";
    } else result.error = error instanceof Error ? error.message : String(error);
    return result;
  } finally {
    try {
      writeFileSync(join(artifactDir, "result.json"), JSON.stringify(result, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
}
