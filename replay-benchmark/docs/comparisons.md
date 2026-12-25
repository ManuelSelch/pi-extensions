# Run comparison

- **Dispatch** measures whether the agent retains earlier rules for labels, lanes and receipts in a long, noisy session. Choose **Dispatch (warm cache)** to add a warmup. Neither proves general coding ability or identical cache behavior next time.
- Select two saved profiles and review the differences. **Quick check** runs one attempt per profile; **Repeat** runs two to five per profile, alternating baseline and candidate. The dashboard shows the full count before launch.
- One comparison runs at a time per dashboard. **Cancel** stops the active subprocess group and skips queued attempts. Already finished attempts remain visible. Cancellation does not undo work or provider usage already incurred.
- Compare task checks, runner failures and grader errors side by side. Wall time, estimated cost and prompt tokens cover the full attempt, including a warmup. See **History** for individual attempts and saved comparisons. If the dashboard exits unexpectedly, the comparison is marked interrupted, not resumed.
- To compare a profile across tasks, use the [pilot suite scorecard](suite-scorecard.md). The dashboard runs and reports one saved pair at a time.

## Save Dispatch once

From the extensions repository root, prepare the existing [Codex Dispatch fixture](../scenarios/README.md#dispatch-long-context) if you don’t already have a prepared experiment, then save an explicit prepared directory:

```sh
node replay-benchmark/scenarios/dispatch-long-context/run-codex.mjs --prepare-only
node replay-benchmark/scenarios/dispatch-long-context/save-dashboard.mjs ../private-replay-results/codex-policy-experiment-EXAMPLE
```

- Use the directory printed as **Experiment**. Preparation and saving do not start live model attempts. Open or refresh the [dashboard](README.md#open-the-dashboard) on that results folder. The same saved inputs remain available on future visits.
- The save command creates `.replay-comparison-catalog.json` beside the experiment and refuses to replace an existing catalog. Only a trusted local operator should configure it. Use one dashboard process per results folder. Without a catalog, History still works.

## What Run again preserves

- The runner saves a private snapshot under `.replay-comparisons/` **before** starting an attempt. It records the scenario, starting commit, resolved profiles and policy, attempt count, runner code and fingerprints of prompt, seed, grader and declared runtime dependencies. The UI shows a safe summary.
- **Run again** verifies the exact saved revisions. If a profile or fixture changed or is unavailable, no attempts start. **Review current inputs** returns to setup without running anything. Revisions pin local inputs, not external provider state, outcomes, live credentials or undeclared dependencies.
- The browser submits saved IDs and revisions, or a saved comparison ID. It cannot supply shell commands, paths or environment overrides. The local API requires the dashboard origin for writes. The existing runner executes trusted local definitions with its usual permissions; this is not a sandbox.
