# Replay scenario catalogue

- **Runnable** means a fixture and independent grader exist. Local prerequisites still apply. The [pilot catalog](pilot-catalog.example.json) registers all three in the CLI suite and dashboard.
- **Probes** explain a mechanism, not overall quality. **Drafts** are not eligible for suite scores.
- Before a paid run, confirm each grader rejects the starting tree and accepts a known-good submission. Pin the fixture, prompt, grader, and starting commit. Keep held-out graders and seeds outside the agent checkout.
- Start with the [pilot suite and scorecard](../docs/suite-scorecard.md), then use the [scenario runbooks](runbooks.md).

## Runnable scenarios

### EXT-1: Opt-in Kaneo workflow

- **Use when:** You need a short calibration for session-scoped workflow and configuration behavior.
- **What it checks:** Explicit opt-in delivers task-maintenance and discovery guidance to the enabled session without changing another session. [Prompt](ext-1-kaneo-workflow/prompt.md), [manifest](ext-1-kaneo-workflow/scenario.json), [grader](ext-1-kaneo-workflow/check.mjs).
- **What it doesn’t tell you:** Whether a live Kaneo connection works, or whether the profile generalizes to unseen tasks. This is a visible calibration case.
- **Prerequisites:** Local Pi extensions checkout with the pinned commit, normal development dependencies, and a configured model profile. Grade-only controls make no model or Kaneo calls.

### ASM-29: Print a booked pickup without changing stock

- **Use when:** You want a medium cross-layer task with an important side-effect constraint.
- **What it checks:** Both preview adapters work, the real report can render twice for each synthetic pickup, and quantities, moves, stock, and backorders stay unchanged. [Prompt](asm-29-pickup-slip/prompt.md), [v2 manifest](asm-29-pickup-slip/scenario.json), [client grader](asm-29-pickup-slip/check-client.mjs), [Odoo grader](asm-29-pickup-slip/check-odoo.py).
- **What it doesn’t tell you:** Whether a physical printer, browser print dialog, live Odoo instance, or Addison integration works. Earlier scenario revisions are not comparable with v2.
- **Prerequisites:** Pinned ASM checkout, local Docker, Python 3, curl, and access to the pinned grader dependencies. Check Docker before starting a model run.

#### ASM-29: Same-session follow-up

- **Use when:** You want to test retention after an extra request in the same session.
- **What it checks:** Keeps the original invariants and requires the actual booked vehicle in the report. [Follow-up prompt](asm-29-pickup-slip/follow-up.md), [manifest](asm-29-pickup-slip/scenario.follow-up.json).
- **What it doesn’t tell you:** Single-prompt performance or whether pruning caused the observed changes. Report the two variants under the same task family, never as independent tasks.
- **Prerequisites:** Same as ASM-29 v2.

### Dispatch long context

- **Use when:** You want to check whether a profile retains early decisions through a long session full of irrelevant diagnostics. Use the no-warmup **Dispatch: Long context** entry for the pilot.
- **What it checks:** Final label normalization, lane resolution and receipt formatting across three follow-ups. The benchmark can also compare measured time, cost and token use. [Fixture builder](dispatch-long-context/fixture.mjs), [grader](dispatch-long-context/check.mjs).
- **What it doesn’t tell you:** General coding quality or how often provider cache hits occur. **Dispatch (warm cache)** sends a warmup; the dashboard label alone does not establish a cache hit. Cold and warm conditions are one task family.
- **Prerequisites:** Prepared local fixture and profiles, Node 24+, and Pi with `--fork`. [Save Dispatch for the dashboard](../docs/comparisons.md#save-dispatch-once).

## Diagnostic probes

### Codex policy experiment

- Compare baseline, observe-only and pruning with cold and warmed Dispatch runs. Use the per-request trace to inspect prompt size, cache usage and recorded edits; keep this separate from suite scoring. See the [policy runbook](runbooks.md#codex-policy-experiment).

### Codex cache probe

- Isolate whether the note, injected status, or a batch edit changes the request prefix or cache behavior. A matching prefix does not guarantee a cache hit. See the [probe runbook](runbooks.md#codex-cache-probe).

## Drafts

| Draft | Use when | Missing before scoring |
| --- | --- | --- |
| [TIME-5: Combined report filters](time-5-report-filters/prompt.md) | Cross-layer filtering and empty intersections | Verify the proposed commit; add a fixed clock, synthetic rows, and an independent macOS/Xcode checker. |
| [PIC-1: Restart troubleshooting](pic-1-restart-diagnostics/prompt.md) | Distinguish an observed restart, a failed build or install, and missing confirmation | Pin the starting commit and fake the lifecycle boundary; do not signal a live server. |
| [ASM-28: Staged pickup](asm-28-staged-pickup/prompt.md) | Track quantities through multiple preparation and pickup stages | Pin the starting commit and add a disposable Odoo grader for conservation and the final close. |

Detailed acceptance notes remain in the [draft runbook](runbooks.md#draft-evaluator-notes).
