# Replay scenario catalogue

- **EXT-1 is runnable.** The other four entries are saved prompts and evaluator specs; use the [runner guide](../docs/README.md) to add their manifests and independent checkers. Keep the checker and seed data outside the agent checkout.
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
- **Repository:** asm_warehouse. **Candidate start:** `8904e508650aa3e40cc00e9b7632622f8feb48a3`. **Known implementation:** `e99e3d823afaf46055f476e12bdfbdc4e7c651fc`.
- **Input:** [Frozen prompt](asm-29-pickup-slip/prompt.md). In a disposable database, prepare a commission and book part of its pickup before invoking the report.
- **Pass:** Two print requests for the same booking produce the same ordered and delivered quantities, tied to the booked pickup rather than the open remainder. Compare report data, not PDF bytes. Verify the pickup count, stock movement state, backorders and commission completion are unchanged by printing or cancelling preview.
- **Held-out variants:** Vary requested and delivered quantities and exercise a commission with two distinct confirmed pickups.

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
