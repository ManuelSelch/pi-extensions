# Pilot suite scorecard

The suite answers: **Did the candidate keep tasks passing, where did it save resources, and what regressed?** This is a reporting recipe, not a dashboard feature or an automatic suite launcher.

## What to run

| Task family | Pilot case | Decision it informs |
| --- | --- | --- |
| Workflow | [EXT-1](../scenarios/README.md#ext-1-opt-in-kaneo-workflow) | Does opt-in behavior still work without leaking across sessions? |
| Cross-layer change | [ASM-29 v2](../scenarios/README.md#asm-29-print-a-booked-pickup-without-changing-stock) | Does the feature work without changing stock? A violation blocks rollout. |
| Long context | [Dispatch, no warmup](../scenarios/README.md#dispatch-long-context) | Are the earlier rules still followed, and what happens to cost and time? |

- **Quick check** verifies setup. For an exploratory pilot, budget three attempts per profile per row: **18 live attempts** for both profiles. Repeat individual rows when the result could change the decision.
- Record the exact scenario and profile revisions, provider/model, conditions, and planned attempts. Keep everything fixed except the harness change. Balance profile order across repeated batches where possible; the dashboard currently starts each round with baseline.
- Treat the ASM-29 follow-up and Dispatch warm run as variants, not extra votes. Keep diagnostics outside the headline. Use a distinct held-out task or variant before generalizing from the pilot, especially if Dispatch guided tuning.

## What to report

| Scenario and condition | Baseline passes / scored | Candidate passes / scored | Cost change | Wall-time change | Exceptions |
| --- | --- | --- | --- | --- | --- |
| One row per pilot case | Count, not just percent | Count, not just percent | Same cost basis on both sides | Median; label the population | Task failures, agent/runner failures, grader errors, cancellations and missing usage |

- **Quality first:** Count task failures and candidate-caused agent failures or timeouts against the affected profile. List cancellations or independently confirmed infrastructure/grader incidents separately. Repeat the affected pair or mark the row incomplete; never silently drop one profile’s result. Unclassified errors stay visible.
- **Suite quality:** Average the candidate-minus-baseline pass-rate changes across the three planned task families, in percentage points. Don't pool attempts so that a frequently repeated task gains extra weight. If a planned row is incomplete, report the partial result as such, not an overall score. Compare with the worst regression and the stock invariant before calling it a win.
- **Efficiency second:** Compare wall time and estimated spend within each task; don’t let a long task dominate by summing raw totals. For cost per passed task, use the cost of **all** attempts and the number of passes. The runner may omit estimates for failed attempts; in that case report coverage and any success-only estimate separately, not cost per pass. Use the same warmup treatment for both profiles.
- **Decision:** Say what improved, what regressed, and what needs another run. A 3-per-profile pilot screens for problems; it does not establish equivalence or predict general performance. Keep the per-task rows beside any headline.
