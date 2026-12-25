# Replay scenario catalogue

- **EXT-1 and ASM-29 are runnable.** The other entries are saved prompts and evaluator specs; use the [runner guide](../docs/README.md) to add their manifests and independent checkers. Keep the checker and seed data outside the agent checkout.
- Before measuring profiles, confirm the checker is red at the starting commit and green on the known implementation. Keep the approved prompt, checker version, and inputs fixed across compared runs. Do not mount this catalogue or the grader inside the agent environment when running held-out scenarios.

## First batch

### EXT-1: Opt-in Kaneo workflow

- **Role:** Short calibration case; use a fake adapter and no task writes.
- **Repository:** Pi extensions. **Pinned start:** `d2e1ac49f7ab896170e308e06287af5edeffb228`. **Known implementation:** `249664f52579ae2965d575b2d31ebc368126703b`.
- **Input:** [Prompt](ext-1-kaneo-workflow/prompt.md) and [fixture manifest](ext-1-kaneo-workflow/scenario.json). The [checker](ext-1-kaneo-workflow/check.mjs) imports the submitted workflow, installs its prompt as a disabled custom step in temporary settings, and drives the real session selection handler through a fake Pi boundary. It does not use a Kaneo connection or a model.
- **Pass:** The enabled session receives task maintenance and discovery guidance without changing a separate disabled session. The checker rejects the starting commit and accepts the known implementation. This is a visible calibration case, not an anti-cheat holdout.
- **Run from the extensions repository:** Have the normal development dependencies installed (`npm ci`), ensure the full start commit is available locally, and confirm the provider and model in the [example profile](ext-1-kaneo-workflow/baseline.example.json) are configured. This command makes real model calls:

```sh
node replay-benchmark/cli.ts \
  replay-benchmark/scenarios/ext-1-kaneo-workflow/scenario.json \
  replay-benchmark/scenarios/ext-1-kaneo-workflow/baseline.example.json \
  ../private-replay-results
```

- **Grade only:** `node replay-benchmark/scenarios/ext-1-kaneo-workflow/check.mjs <path-to-historical-checkout>` uses no model and needs only the benchmark repository's installed dependencies.

### TIME-5: Combined report filters

- **Role:** Medium cross-layer case; requires the businessToGo Time macOS/Xcode test setup. The sparse ticket was expanded using the matching report-filter change.
- **Repository:** businessToGo Time. **Candidate start:** `40919657dfcb4535dd0077fc00ce79cafd8b72c4` (approved mockup present). **Known implementation:** `b171d35ed287a3bf68ec9fef6460155a3db37be6`.
- **Input:** [Frozen prompt](time-5-report-filters/prompt.md). Seed synthetic entries in and out of the selected period and in different projects or other supported categories. Pin locale, time zone and time if the report uses relative periods.
- **Pass:** Combined filters return the exact intersection. Clearing either leaves the other applied. With no extra filter, the original period result is unchanged.
- **Held-out variants:** Change periods, dates and category assignments. Include a combination whose intersection is empty.

### ASM-29: Print a booked pickup without changing stock

- **Role:** Medium Odoo case with a clear side-effect invariant; no physical printer.
- **Repository:** asm_warehouse. **Pinned start:** `8904e508650aa3e40cc00e9b7632622f8feb48a3`. **Known implementation:** `e99e3d823afaf46055f476e12bdfbdc4e7c651fc`.
- **Input:** [Prompt](asm-29-pickup-slip/prompt.md) and [fixture manifest](asm-29-pickup-slip/scenario.json). Version 2 explicitly approves revision 8 within the replay, grades both inline preview adapters, and accepts article row headers in the report. Earlier attempts remain under the previous scenario ID and should not be pooled with v2. Update the manifest’s `repository` in a local copy if your ASM checkout lives elsewhere.
- **Checks:** The [client checker](asm-29-pickup-slip/check-client.mjs) drives a submitted controller and preview adapter with fake UI services. The [Odoo grader](asm-29-pickup-slip/check-odoo.py) renders the actual submitted report twice for each of two synthetic pickups and checks that original quantities, stock, moves and backorders are preserved. No browser, printer, live Odoo, or Addison is used. Physical print-dialog behavior is not covered.
- **Prerequisites:** Local Docker, Python 3 and curl. The grader uses pinned Odoo/PostgreSQL images and downloads a pinned OCA dependency. Start Docker and check `docker info` before launching paid runs; grading happens after the model finishes. Containers publish no ports, mount only the submitted addon and fixture dependency, and use an internal Docker network.
- **Run both existing profiles:**

```sh
for profile in normal-pi normal-pi-palimpsest; do
  node replay-benchmark/cli.ts \
    replay-benchmark/scenarios/asm-29-pickup-slip/scenario.json \
    "../private-replay-results/$profile.json" \
    ../private-replay-results
done
```

- **Compare:** Read `usage.contextEdits`, `input`, `cacheRead`, and `cacheWrite` in each `result.json` alongside the dashboard. A context edit count alone does not establish savings or which extension caused each edit.

#### ASM-29: Same-session follow-up

- **Fixture:** [Two-prompt manifest](asm-29-pickup-slip/scenario.follow-up.json). It starts at the same commit, sends the v2 implementation prompt, then sends the [booked-vehicle follow-up](asm-29-pickup-slip/follow-up.md) in the same session. The grader still checks the original invariants and requires **Abholfahrzeug** to show the actual destination vehicle for two synthetic pickups.
- **Run both profiles:** Substitute `scenario.follow-up.json` for `scenario.json` in the command above. Expect real model calls for both prompts per profile. Keep this comparison separate from the single-prompt v2 runs.
- **Compare phases:** The dashboard shows totals under `asm-29-pickup-slip-follow-up`; `result.json.phases[1]` isolates follow-up time, usage, cache reads and writes, and context edits. A shorter follow-up alone does not identify pruning, and one follow-up can show a cache rebuild without enough later requests to amortize it.

### Dispatch long context

```sh
node replay-benchmark/scenarios/dispatch-long-context/run.mjs
```

- Run from this repository with Node 24+, dependencies installed, current Pi with `--fork`, and the local `../private-replay-results/normal-pi.json` and `normal-pi-palimpsest.json` profiles. Keep Palimpsest disabled globally for the baseline. This command makes live model calls; add `--prepare-only` to create or verify the frozen seed without calling a model.
- Both profiles fork the same synthetic transcript with fresh session/cache IDs and intentionally cold historical timestamps. The seed contains about 224k locally tokenized diagnostic tokens: archived build logs, file reads, and discarded debugging paths. It also contains early decisions that the same three small follow-ups rely on. The [checker](dispatch-long-context/check.mjs) grades all three behaviors on the final patch, not the agent's claims.
- The first live request must report 220–260k input tokens (cached or uncached) for **each** profile or the comparison is marked inconclusive. The command prints per-prompt usage and edits, cumulative cost differences, and links by path to both `result.json` reports. Inspect `events.jsonl` around edits for request-by-request context and cache changes. The cost comparison is observed over three follow-ups, not a forecast or a guarantee of cold provider caches.

#### Codex policy experiment

```sh
node replay-benchmark/scenarios/dispatch-long-context/run-codex.mjs
```

- Runs the same three follow-ups with baseline, observe-only and pruning profiles, first cold and then in reverse profile order after a one-request warmup. Add `--reverse` to reverse both the condition order and the profile order within each condition. Add `--candidate-only` to retest the pruning profile against saved controls, or `--prepare-only` for setup without model calls.
- The experiment makes a temporary-use copy of the locally installed Palimpsest 0.2.0 under the private results directory; it doesn't enable or modify the installed extension. Observe-only reports plans to stderr without exposing an editing prompt or applying edits.
- The [Codex policy](dispatch-long-context/codex-policy.mjs) budgets for a complete miss on the retained prompt at ordinary input pricing. It opts into a batch of large tool results only if the estimated savings repay that miss within the experimental request budget. It rejects edits outside the nominated tool results or edits that save too little. The agent still decides what it can discard, using its first tool call to prune or skipping the batch if a separate inspection would be necessary. The Codex candidate writes edit diagnostics to stderr instead of injecting the tool-result status message that caused a prefix cache miss in the probe.
- `comparison.json` records per-request cache usage, seed edits, and graded outcomes. Its top-level cost, wall time, total prompt tokens and average prompt size after the first measured request exclude warmup. For a warm result to count, at least 80% of the first measured request must be cached. Warmup traffic still appears in the ordinary run reports and costs money.

#### Codex cache probe

```sh
node replay-benchmark/scenarios/dispatch-long-context/run-cache-probe.mjs
```

- Runs a fresh small control and a warmed long-context probe. The warmed controls hold the model, tool and system instructions fixed and toggle the Palimpsest note and status separately. The probe also includes the fixed candidate (Codex instructions, no injected status) and an explicit batch. Add `--prepare-only` for setup without model calls.
- The batch is preapproved **only for the synthetic seed’s 12 diagnostic results**, pinned by message ID and exact contents. It still has to meet the Codex savings threshold. It makes no edits in the fresh small control. Nothing is enabled globally.
- The probe requires exactly one call to the marker tool and two measured assistant requests per attempt. It logs how many initial payload items match, which top-level settings changed, and WebSocket counters if available from the installed Pi adapter. It does not log payload contents in the diagnostic summary or claim that a matching prefix guarantees a provider hit.

## Later batch

### PIC-1: Restart troubleshooting

- **Role:** Failure-handling case; fake the process/install/build boundary.
- **Repository:** Pi Chat. **Starting commit:** Not verified.
- **Input:** [Frozen prompt](pic-1-restart-diagnostics/prompt.md). Simulate a normal restart, an installation or build failure, and a restart without confirmation. Do not signal a real Pi Chat host.
- **Pass:** Normal restart reports progress and success. Build or installation failure leaves the existing server running and explains the failed stage. Lost confirmation produces an unknown outcome, not a confirmed failure or success.

### ASM-28: Collect a commission in stages

- **Role:** Longer inventory case for context management; use a disposable Odoo fixture.
- **Repository:** asm_warehouse. **Starting commit:** Not verified; choose a revision with partial preparation already supported but without staged pickup.
- **Input:** [Frozen prompt](asm-28-staged-pickup/prompt.md). Request 10 units, prepare 6, and confirm pickup of 4 into an eligible vehicle.
- **Pass:** After the first pickup, 4 units await preparation, 2 remain collectible and 4 are collected. Collect the 2, then prepare and collect the remaining 4. Each booking moves only its own quantity; the commission stays open until the last confirmed booking. Native Inventory and ASM agree on quantities and backorders.
- **Held-out variants:** Vary counts and pickup order while maintaining both types of remainder after the first booking. Grade conservation of quantity and the final close condition, not just the published example.
