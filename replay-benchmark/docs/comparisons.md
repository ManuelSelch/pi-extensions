# Run scenario

- The dashboard offers one scenario at a time from the supplied local catalog. Use the plain Dispatch case for the pilot; the warmed Codex experiment is a separate diagnostic and does not guarantee a cache hit.
- Select two saved profiles and review the differences. **Quick check** runs one attempt per profile; **Repeat** runs two to five per profile, alternating baseline and candidate. The dashboard shows the full count before launch.
- One scenario or suite runs at a time per dashboard. **Cancel** stops the active subprocess group and skips queued attempts. Already finished attempts remain visible. Cancellation does not undo work or provider usage already incurred.
- Compare scenario checks, runner failures and grader errors side by side. Wall time, estimated cost and prompt tokens cover the full attempt, including a warmup. Diagnostic runs are not listed in **Suite results**.
- To compare profiles across scenarios, use [Run suite](suite-scorecard.md).

## Configure the pilot

- Copy the [catalog](../scenarios/pilot-catalog.example.json) and [suite](../scenarios/pilot-suite.example.json) examples to the private results directory as `replay-pilot-catalog.json` and `replay-pilot-suite.json`. Catalog entry paths are relative to the catalog; dependency paths are relative to their manifests. Adjust the examples if your directory layout differs.
- Save the [stock](../profiles/pi-stock.json) and [Palimpsest](../profiles/pi-palimpsest.example.json) profiles there as `pi-stock.json` and `pi-palimpsest.json`. Set the candidate's extension path and declare any additional source/config dependencies in the catalog. Keep provider, model and thinking matched and put no secrets in profiles.
- Set `REPLAY_ASM_REPOSITORY` to your absolute ASM checkout path, [prepare the frozen Dispatch fixture](../scenarios/runbooks.md#dispatch), and [prepare the PIC-9 fixture](../scenarios/runbooks.md#pic-9-move-a-worktree-conversation) with `REPLAY_PIC_REPOSITORY` set to its absolute path. Then validate controls and use the [suite plan](suite-scorecard.md#run-the-pilot) before a live run. If a target is unavailable, use a separate catalog and suite without it for a partial comparison.
- Start the built dashboard with `node replay-benchmark/history/cli.ts ../private-replay-results 5185 ../private-replay-results/replay-pilot-catalog.json` (with the same repository environment variables). No scenario-specific registration command is needed. **Run suite** reads `replay-pilot-suite.json` in the results directory and resolves the catalog referenced in that file. **Run scenario** uses the dashboard’s catalog argument.

## Save the Dispatch diagnostic separately

From the extensions repository root, prepare the existing [Codex Dispatch fixture](../scenarios/README.md#dispatch-long-context) if you don’t already have a prepared experiment, then save an explicit prepared directory:

```sh
node replay-benchmark/scenarios/dispatch-long-context/run-codex.mjs --prepare-only
node replay-benchmark/scenarios/dispatch-long-context/save-dashboard.mjs ../private-replay-results/codex-policy-experiment-EXAMPLE ../private-replay-results/replay-dispatch-diagnostic.json
```

- Use the directory printed as **Experiment**. Neither command starts an agent. Pass the new diagnostic catalog as the dashboard's third argument. The save command never overwrites an existing catalog.
- Without an explicit catalog the dashboard looks for `.replay-comparison-catalog.json` in the results directory. A pre-cleanup catalog that puts `env` on a catalog entry must be regenerated or updated to put `env` in the referenced profile. Prior attempt history remains readable; old comparison revisions cannot be rerun against changed inputs. Use one dashboard process per results directory.

## What Run again preserves

- The runner saves a private snapshot under `.replay-comparisons/` **before** starting an attempt. It records the scenario, starting commit, resolved profiles and policy, attempt count, runner code and fingerprints of prompt, seed, grader and declared runtime dependencies. The UI shows a safe summary.
- **Run again** verifies the exact saved revisions. If a profile or fixture changed or is unavailable, no attempts start. **Review current inputs** returns to setup without running anything. Revisions pin local inputs, not external provider state, outcomes, live credentials or undeclared dependencies.
- The browser submits saved IDs and revisions, or a saved comparison ID. It cannot supply shell commands, paths or environment overrides. The local API requires the dashboard origin for writes. The existing runner executes trusted local definitions with its usual permissions; this is not a sandbox.
