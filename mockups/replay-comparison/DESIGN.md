# Run comparison

- **Revision:** 1 / default (`replay-comparison`). **Status:** Approved for implementation. The user replied “approved” to the revision 1 preview handoff.
- **Goal:** Start a deliberate, repeatable comparison from Pi Bench. Dispatch is the only scenario family; its two saveable conditions are cold and warm cache.
- **Layout:** Comparison opens first; the History tab retains the attempt chart, filters, table and details view. Setup reads top to bottom: scenario guidance, named profiles and differences, count and launch. Columns stack on narrow screens.
- **Execution:** Simulated attempts run in alternating profile order. Quick check is one attempt each. Repeat offers 2–5 attempts per profile. Cancel leaves finished attempts visible and distinguishes the interrupted attempt from the ones not started.
- **Review:** Results distinguish task failures, runner errors and grader errors, and show a readable snapshot. Mixed outcomes and changed-profile states are available in the dev toolbar. Run again uses the saved snapshot in the normal demo; the changed-profile example blocks and offers to review current values before starting a new comparison.
- **Limits:** No live runner, API, durable persistence, editors or arbitrary command input. Attempts, configuration snapshots and drift are fake; history shows existing sample attempts. Reloading or changing toolbar state resets local interactions. Production must persist resolved inputs and verify that pinned dependencies are still executable or explain what changed before launch.
