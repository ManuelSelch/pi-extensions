# Pilot suite scorecard

The suite answers: **Did the candidate keep scenarios passing, where did it save resources, and what regressed?** One saved suite lists all scenarios to benchmark against the same profiles.

## What to run

| Task family | Pilot case | Decision it informs |
| --- | --- | --- |
| Workflow | [EXT-1](../scenarios/README.md#ext-1-opt-in-kaneo-workflow) | Does opt-in behavior still work without leaking across sessions? |
| Cross-layer change | [ASM-29 v2](../scenarios/README.md#asm-29-print-a-booked-pickup-without-changing-stock) | Does the feature work without changing stock? A violation blocks rollout. |
| Long context | [Dispatch, no warmup](../scenarios/README.md#dispatch-long-context) | Are the earlier rules still followed, and what happens to cost and time? |
| Session lifecycle | [PIC-9](../scenarios/README.md#pic-9-move-a-worktree-conversation) | Does moving a chat archive only the saved source after the fork succeeds? |

- **Quick check** verifies setup. For an exploratory pilot, budget three attempts per profile per row: **24 live attempts** for both profiles with the four-case example. Repeat individual rows when the result could change the decision.
- Record the exact scenario and profile revisions, provider/model, conditions, and planned attempts. Keep everything fixed except the harness change. Balance profile order across repeated batches where possible; the dashboard currently starts each round with baseline.
- Treat the ASM-29 follow-up and Dispatch warm run as variants, not extra votes. Keep diagnostics outside the headline. Use a distinct held-out task or variant before generalizing from the pilot, especially if Dispatch guided tuning.

## Run the pilot

- [Configure the catalog and profiles](comparisons.md#configure-the-pilot). First run the grade-only controls for every planned scenario; don't start a paid ASM run until Docker and both controls work.
- In Pi Bench, open **Run suite** to review the saved plan. A launch is rejected if the reviewed plan changed. **Cancel suite** stops the active attempt and skips queued work.
- Select **View scorecard** after a run ends to open its entry in **Suite results**. Past runs remain available after restarting. Diagnostic scenario runs and older attempt history are not shown.
- From the CLI, preview the pinned revisions, schedule and total attempts without launching Pi:

```sh
node replay-benchmark/cli.ts suite ../private-replay-results/replay-pilot-suite.json ../private-replay-results --plan
```

- Remove `--plan` to run. CLI and dashboard use the same runner. It alternates which profile goes first across rounds and scenarios, stops if a pinned input changes, and writes a checkpoint to `.replay-suites/suite-*/suite.json` before launch and after each attempt. Refresh **Suite results** by reloading the dashboard after a standalone CLI run. Don't run the CLI and dashboard against the same results directory concurrently.
- The report scores pass, task failure and agent timeout. Grader/runner errors, cancelled attempts and ambiguous agent failures leave rows incomplete and suppress the suite headline. Exit `0` means every attempt passed, `1` means review a failure or incomplete run, and `2` means input or suite execution error. See the run IDs and named checks before deciding whether a candidate regressed.

## Compare saved runs

- In **Suite results**, choose a reference and up to three saved profiles or revisions. The charts only compare matching pinned scenarios (including order and grader), original baseline revision, repeat count, and declared **Provider**, **Model**, and **Thinking** settings. Other runs remain available individually.
- **Pass rate** averages scenario pass rates equally. **Agent time** and **Prompt tokens** use per-scenario medians; the overall view shows the median of relative changes against the reference. It does not sum unlike scenarios or mix pass rate with efficiency.
- Prompt tokens come from the individual attempt reports and include uncached input, cache reads and cache writes. Missing measurements are unavailable, not zero. Each series represents one saved run, not pooled repeats across runs.

## What to report

| Scenario and condition | Baseline passes / scored | Candidate passes / scored | Cost change | Wall-time change | Exceptions |
| --- | --- | --- | --- | --- | --- |
| One row per pilot case | Count, not just percent | Count, not just percent | Same cost basis on both sides | Median; label the population | Task failures, agent/runner failures, grader errors, cancellations and missing usage |

- **Quality first:** Count task failures and candidate-caused agent failures or timeouts against the affected profile. List cancellations or independently confirmed infrastructure/grader incidents separately. Repeat the affected pair or mark the row incomplete; never silently drop one profile’s result. Unclassified errors stay visible.
- **Suite quality:** Average the candidate-minus-baseline pass-rate changes across the planned task families, in percentage points. Don't pool attempts so that a frequently repeated task gains extra weight. If a planned row is incomplete, report the partial result as such, not an overall score. Compare with the worst regression and the stock invariant before calling it a win.
- **Efficiency second:** Compare time and spend within each task; don’t sum raw totals across tasks. The suite reports median observed agent time with sample counts and cost per pass only when every recorded attempt has a cost estimate and at least one passed. Use the same warmup treatment for both profiles.
- **Decision:** Say what improved, what regressed, and what needs another run. A 3-per-profile pilot screens for problems; it does not establish equivalence or predict general performance. Keep the per-task rows beside any headline.
