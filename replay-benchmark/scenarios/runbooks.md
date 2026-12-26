# Scenario runbooks

Run commands from the extensions repository root. Unless noted, replay commands call a live model and write private results.

## EXT-1 calibration

- Pinned start: `d2e1ac49f7ab896170e308e06287af5edeffb228`. Known implementation: `249664f52579ae2965d575b2d31ebc368126703b`.
- Use [grade](../docs/README.md#validate-a-grader-without-a-model) with the [EXT-1 manifest](ext-1-kaneo-workflow/scenario.json). For the positive control, save `git diff --binary <start> <known implementation>` as the patch. The grader drives the real session-selection handler through a fake Pi boundary, imports the submission but not its tests, and prevents live fetches.

## ASM-29 pickup slip

- Pinned start: `8904e508650aa3e40cc00e9b7632622f8feb48a3`. Known implementation: `e99e3d823afaf46055f476e12bdfbdc4e7c651fc`. Set `REPLAY_ASM_REPOSITORY` to the absolute checkout path; don't change the starting commit for the pilot. Use the same `git diff --binary` approach in that repository for the positive control. A Docker infrastructure failure is a grader error, not evidence that the patch failed.
- v2 explicitly approves revision 8 in the replay and accepts article row headers. Do not mix it with the older scenario ID. The Odoo grader uses pinned Odoo and PostgreSQL images, downloads a pinned OCA dependency, publishes no ports, and mounts only the submitted addon and fixture dependency.
- Use the [v2 manifest](asm-29-pickup-slip/scenario.json) with the replay CLI once per saved profile. For a separate two-prompt comparison, use [the follow-up manifest](asm-29-pickup-slip/scenario.follow-up.json). Its second phase isolates the follow-up’s usage and time; dashboard totals include both prompts.
- Read `usage.contextEdits` alongside input/cache usage and check verdicts. An edit count does not establish savings or which component made the edit.

## Dispatch

- [Seed preparation and direct comparison](dispatch-long-context/run.mjs) fork the same synthetic transcript with fresh session/cache IDs and intentionally cold historical timestamps. The seed includes roughly 224k locally tokenized diagnostic tokens plus early decisions that the later tasks require.
- `node replay-benchmark/scenarios/dispatch-long-context/run.mjs --prepare-only` prepares or verifies the frozen seed without model calls. Omit the option for the original comparison using `normal-pi.json` and `normal-pi-palimpsest.json` in the private results folder. Keep Palimpsest disabled globally for the baseline.
- Grade the prepared `scenario.json` unchanged, then with the [known-good patch](dispatch-long-context/known-good.patch). Both controls are offline; use them before adding the case to your suite.
- The direct comparison treats a first live request outside 220–260k reported input tokens (cached or uncached) as inconclusive. The dashboard reports run/check outcomes but does not apply the experiment's token or cache-validity gates. Inspect the result and request trace separately if making a context or caching claim.

### Codex policy experiment

```sh
node replay-benchmark/scenarios/dispatch-long-context/run-codex.mjs
```

- Runs baseline, observe-only and pruning; starts cold, then reverses profile order after a one-request warmup. `--reverse` flips both orders. `--candidate-only` retests the candidate against saved controls. `--prepare-only` makes no model calls.
- Copies local Palimpsest 0.2.0 into the private experiment directory instead of changing the installed extension. Observe-only reports plans to stderr without applying edits.
- The [policy](dispatch-long-context/codex-policy.mjs) permits batches on nominated tool results large enough to pay for a cache miss. The agent may prune or skip; the candidate writes diagnostics to stderr rather than injecting the status that caused a prefix miss in the probe.
- The experiment records per-request cache usage, seed edits and outcomes. Its summary cost, time, total prompt tokens and later mean prompt size exclude warmup. Warm validity requires at least 80% cache reads on the first measured request. Dashboard totals include the warmup and are not directly interchangeable.

### Codex cache probe

```sh
node replay-benchmark/scenarios/dispatch-long-context/run-cache-probe.mjs
```

- Compare a fresh small control with a warmed long-context probe. The warmed controls hold model, tools and system instructions fixed and toggle the note and status separately, alongside the fixed candidate and an explicit batch. Add `--prepare-only` to avoid live calls.
- The explicit batch is restricted to the synthetic seed’s 12 pinned diagnostic results and must meet the savings threshold. It makes no edits in the small control and enables nothing globally.
- Requires one marker-tool call and two measured assistant requests per attempt. Logs matching-prefix counts, changed top-level settings, and available WebSocket counters, not payload contents.

## TIME-5 combined report filters

- Pinned start: `40919657dfcb4535dd0077fc00ce79cafd8b72c4`. Known implementation: `b171d35ed287a3bf68ec9fef6460155a3db37be6`. Set `REPLAY_TIME_REPOSITORY` to the absolute checkout path for the shared manifest, or use a direct repository path in a private manifest.
- Run [grade-only controls](../docs/README.md#validate-a-grader-without-a-model) with the [TIME-5 manifest](time-5-report-filters/scenario.json). The starting tree must fail the filter assertions; it should still pass the default week assertion. Generate the positive patch with `git diff --binary <start> <known implementation>`; expect every assertion to pass.
- The [Swift host](time-5-report-filters/Host.swift) stands in for storage and rendering only. The grader runs the submitted reducer and report projection with UTC dates and synthetic records. No simulator, package download, Kimai login, or model is required for grading.
- When adding TIME-5 to a catalog, list `Host.swift` and `Assertions.swift` as scenario dependencies so their revisions are pinned alongside the checker.

## PIC-9: Move a worktree conversation

- Build a new bare fixture with the command below (from the extensions repository root). It pins Pi Chat at `be7922943e4a274b8d6a3b99a7ea88dca407063f` and removes only the source archive call. The printed start commit must match the [manifest](pic-9-worktree-session/scenario.json).

```sh
node replay-benchmark/scenarios/pic-9-worktree-session/prepare.mjs <pi-chat-checkout> <new-fixture-repository>
```

- Set `REPLAY_PIC_REPOSITORY` to the absolute fixture path, or use that path directly in a private manifest. For the positive control, run `git diff --binary <start> <reference> -- plugins/worktrees/src/host/index.ts` in the fixture repository and save it outside the target checkout.
- Use [grade-only controls](../docs/README.md#validate-a-grader-without-a-model): the seed fails the saved move and retry, while the reference patch also passes those cases. Both pass the unsaved move and separate blank chat. No live Pi Chat host or model is needed for grading.

## Draft evaluator notes

- **PIC-1:** Simulate success, build or install failure, and lost confirmation at a fake lifecycle boundary. Failures before replacement leave the existing server running and identify the failed stage; missing confirmation yields an unknown outcome.
- **ASM-28:** Begin with 10 units requested, 6 prepared, and a pickup of 4. The first booking leaves 4 awaiting preparation, 2 collectible, and 4 collected. The commission closes only after the remaining pickups. Vary counts and order while maintaining both types of remainder, conserving quantity and keeping native Inventory and ASM in agreement.
