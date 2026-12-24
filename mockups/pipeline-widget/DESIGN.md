# Compact pipeline widget

- Compact variant, revision 1: **approved** by the user in chat after the preview handoff. Browser approximation of the Pi Chat widget with fake local data.
- Fresh worktree: one `Local 0/19 run` row, even when suites contain jobs.
- Mixed results: keep running and failed rows, omit passed rows, and summarize untouched standalone suites. Untouched grouped suites show one row each; partially run suites show at most one count for unrun jobs.
- Setup failure: expose the failed prepare row without showing an unrun suite list. GitHub rows are outside this change.
- Existing widget collapse is simulated. In Pi, `/pipeline` remains the way to see all names and outcomes; the mockup does not run commands.
