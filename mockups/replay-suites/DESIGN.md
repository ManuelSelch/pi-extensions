# Run saved suite and view results

- Revision 4, default variant: **approved** for implementation. User: “approved. implement”.
- One configured, read-only suite covers all selected scenarios. Run suite shows profiles, shared settings, scenario list, repeat count, and expandable run order.
- Run suite shows live progress. Cancel stops the active attempt and skips queued work; completed attempts remain in the scorecard. View scorecard opens that exact run in Suite results.
- Suite results replaces History. The newest run appears first; selecting a run shows its scorecard and attempt exceptions. Run scenario compares profiles on one scenario for diagnostics; these runs never appear in Suite results. No old files are migrated or deleted.
- Show a quality headline only when every scenario is scored. Flag scenario regressions and grader errors separately; efficiency is secondary and missing measurements are unavailable.
- The toolbar exposes the plan, list, completed and grader-error scorecards, and empty states. Data and run lifecycle are simulated in memory. Narrow layouts wrap controls and scroll wide tables.
