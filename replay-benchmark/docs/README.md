# Pi replay benchmark

- Run one real Pi attempt against a pinned coding scenario, then grade its patch independently of the assistant's final answer.
- Use the CLI for single attempts, grade-only controls and the [pilot suite](suite-scorecard.md). Use Pi Bench to review results and launch individual saved comparisons.
- Requires Node.js 24+, Git, and a Pi build with the `agent_settled` JSON event on macOS or Linux. It is not an auto-loaded Pi extension.

## Configure an attempt

The [scenario catalogue](../scenarios/README.md) separates runnable tasks, diagnostic probes, and drafts. Use the [pilot suite scorecard](suite-scorecard.md) to compare a profile across tasks.

In a **separate directory** from the target repository, put `scenario.json`, `prompt.md`, and your trusted checker. Example `scenario.json`:

```json
{
  "id": "fix-value",
  "repository": "../my-project",
  "start": "0123456789abcdef0123456789abcdef01234567",
  "prompt": "prompt.md",
  "timeoutSeconds": 900,
  "checks": [
    { "id": "acceptance", "command": ["node", "{fixtureDir}/check.mjs"], "timeoutSeconds": 60 }
  ]
}
```

- Replace `start` with the full starting commit hash. Repository and prompt paths are relative to the scenario file. Use `"repository": {"env":"REPLAY_MY_REPOSITORY"}` when the repository lives at a machine-specific location; set that variable to its absolute path. Write the task in plain text; an initial `@` would be parsed by Pi as a file attachment and is rejected.
- The checker script runs with the grading checkout as its working directory. Exit zero only when acceptance passes. Keep trusted assertions outside the submitted patch; scripts in the submission are not independent graders. Checks run in order in the same grading checkout and may prepare dependencies there.
- A [profile](../profiles/pi-stock.json) is a reusable Pi command, not tied to a scenario or a comparison role. Pin provider, model and thinking; use `--no-extensions` plus explicit `-e` paths to isolate an extension. `{profileDir}` expands within profile arguments. Optional `env` adds non-secret variables to the agent only. CLI and dashboard read the same profile. Don’t supply session, continuation or mode flags; the runner supplies them. Commands run without a shell.

```sh
node replay-benchmark/cli.ts path/to/scenario.json path/to/baseline.json path/to/private-results
```

- Change only the profile for a candidate run. Use the same input fixture and independent checks. Verify that your checker rejects the untouched starting tree and accepts a known-good submission before comparing profiles.
- Optional `followUps` lists prompt files relative to the scenario, in delivery order. Pi runs them in the **same session and process** after each preceding prompt settles. The scenario timeout covers the whole agent run; the external checker grades the final patch, not each phase.
- Optional `seedSession` names a frozen Pi session `.jsonl` relative to the scenario. Pi forks it into the attempt's session directory with a fresh ID; the source is not modified. Keep seeds outside the target checkout and omit prior edits if you want the edit count to describe only the attempt. See the [long-context fixture](../scenarios/README.md#dispatch-long-context).
- A check may declare `failureExitCode` to distinguish a task verdict from a broken grader. Zero passes; the declared code fails the task; other nonzero exits, spawn errors, signals and timeouts are grader errors. Without a declaration, normal nonzero exits are task failures.
- Exit codes: `0` passed, `1` failed check, grader or Pi run, `2` invalid invocation/configuration or runner error. Each started attempt writes a unique directory with `result.json`, Pi events and stderr, any saved session, and (after normal Pi completion) the patch and check logs. Keep these out of Git: they may contain task data, reasoning, credentials emitted by tools, or private code.

## Validate a grader without a model

```sh
node replay-benchmark/cli.ts grade scenario.json results
node replay-benchmark/cli.ts grade scenario.json results known-good.patch
```

- The first command grades the pinned tree unchanged; the second applies a patch to a fresh grading checkout. Both use the same checks as a replay, with private `grade.json` and check logs. Neither launches Pi or appears in run history.
- Require red on the starting tree, green on a known-good patch, and a distinct grader error on broken infrastructure. For a critical invariant, also test a patch that meets the visible feature but violates the invariant.

## Open the dashboard

```sh
npm --prefix replay-benchmark/history/web ci
npm --prefix replay-benchmark/history/web run build
node replay-benchmark/history/cli.ts ../private-replay-results
```

- Open [http://127.0.0.1:5185/](http://127.0.0.1:5185/). The optional second CLI argument sets the port.
- The Pi Chat preview can embed the dashboard when the server is started with Pi Chat’s `PI_CHAT_HOST` and `PI_CHAT_PORT`. Only that exact loopback origin can frame it; without a valid local configuration, use the direct link. Embedding doesn’t grant the parent access to comparison endpoints.
- Pass a catalog as the third CLI argument to select your [pilot inputs](comparisons.md#configure-the-pilot). In **History**, use **Refresh** to pick up finished attempts from the CLI.
- Filter the chart and run table by scenario and profile. Choose **All scenarios** for a separate plot and scale per scenario, using the same metric and profile colors throughout. **All profiles** works with either scenario scope. Medians are shown only for a single scenario.
- Choose wall time, estimated cost, peak context, or total prompt tokens. Each plot shows up to 24 recent matching attempts for its scenario. Select a table row or chart point for run details. Results include any warmup; use the Codex `comparison.json` for warmup-excluded values.
- Missing metrics are omitted from charts and shown as a dash in details; a measured zero is shown as zero. For saved reports with complete input/cache counters, total prompt tokens can be calculated even if the new fields were not recorded. Medians use passed runs.
- History uses profile IDs in filters, charts, and run details. For example, `candidate` groups attempts with that ID regardless of the name shown in comparison setup.
- The [dashboard server](../history/server.ts) binds to loopback and projects the public metrics and outcomes from completed `result.json` reports. Unfinished attempts without a final report are not listed; unreadable reports are counted and skipped. Stderr, transcripts, patches, raw snapshots and artifact paths aren’t served.

## What is measured

- Fresh shallow checkout with no configured origin. The runner captures tracked changes and non-ignored new files as a binary-capable Git patch and applies it to a second checkout at the same commit. It grades the working-tree submission, not the agent's Git history or its working directory. No dependency setup or submodule checkout is implicit.
- Agent wall time excludes checkout and grading; checks have their own time limits. Timeouts kill the subprocess group, not deliberately detached processes.
- Input, output, cache tokens, and estimated USD come from Pi's completed assistant messages and successful compactions with reported usage. First prompt tokens is the first new assistant request's reported input plus cached input; peak prompt tokens is the largest reported total. Neither counts usage from forked history or tokenizes future requests. Cost is an estimate, not a bill; it is null on failed/incomplete runs, missing usage, or a zero reported price with nonzero tokens. Unreported provider work and external tool services are not priced. `usage.contextEdits` counts persisted Pi `context_edit` entries from this attempt's saved sessions (including any Pi recovery edits); it is null if the session is missing or unreadable.
- `totalPromptTokens` adds uncached input, cache reads and cache writes across all measured requests, including reported compactions. `averagePromptTokensAfterFirst` averages only assistant requests after the first; it separates smaller prompts from simply making fewer requests. Both are null when usage is incomplete; the average is also null when there is no later assistant request. Output tokens are not part of either metric.
- This is a local benchmark for trusted repos, profiles, and checkers, **not an anti-cheat sandbox**. Processes inherit the caller's permissions, environment and network access. The checkout separation prevents accidental contamination, not deliberate tampering. Use a disposable VM or container and a separately protected grader for untrusted runs or hidden tests.

- For multi-prompt attempts, `result.json.phases` records each prompt's completion status, wall time up to its observed settlement, token/cache usage, estimated cost, and emitted `context_edit` count. Phase time excludes checkout and grading; the first phase includes Pi startup. The dashboard still displays attempt totals.
- One attempt per invocation; use the same scenario and a different profile for a paired comparison.
