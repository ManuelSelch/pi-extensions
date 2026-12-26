# Pi widget and automatic execution

[Pipeline overview](README.md)

## Widget and automatic execution


```text
✗ Local           1/3  3m
  ✗ integration 12m
    1 suite not run
```

```text
◐ Local           1/2  just now
  › integration running 24s
```

- No local config (or no suites) means no local rows and no setup reminder; GitHub rows remain independent. With neither local nor remote rows, the widget is hidden. Invalid/unreadable local configuration hides the widget; `/pipeline status` exposes the error.
- Local status renders after reading configuration and saved results, without waiting for the source fingerprint scan or GitHub. Automation still requires a completed fingerprint and its quiet-period checks. The remote section appears or updates independently; a remote failure leaves local results visible. While a remote refresh is pending, its previous session result remains visible. A remote-only widget stays hidden until the first remote response.
- The widget shows the latest preparation/test outcomes, never approval messages. Source edits do not change the displayed outcome. Cancelled and timed-out runs remain distinct.
- A fresh worktree shows one local summary (for example, `○ Local  0/19 run`) and a preparation row only if setup is running or needs attention. After the first suite or job starts, passing results stay compact and running, failed, cancelled and timed-out results are named in declaration order. Unrun standalone suites share a count; grouped suites show unrun job counts, not individual unrun jobs. `/pipeline status` stays fully expanded.
- The local summary counts passing suites and shows the age of the latest suite/job result, never preparation. Summary counts and ages align with GitHub rows. The native TUI truncates long lines; RPC uses text-line widgets for clients such as Pi Chat. Theme changes use the current theme.
- While a UI session is open, poll source/config/shared results every 5 seconds (1 second while a suite is running), with immediate refreshes after file tools and persisted run-state changes. No recursive file watchers.
- Automation is opt-in per command-only suite or job (using its effective inherited or overridden setting). It begins only after an `agent_settled` event, not on startup or reload. Wait for at least **2 seconds of quiet code** and a **60-second per-command cooldown** after the previous result. Polls keep detecting edits while idle after that settled turn.
- Never rerun an unchanged tested snapshot just because it is old or it failed/cancelled/timed out. Use a manual run to retry unchanged code. Source/config changes or changes detected during a run make it eligible after cooldown.
- Background runs **only refresh the widget**: no notifications, model messages or confirmation popups. Unapproved external commands stay paused until a manual run/configuration approval through the native popup. Busy worktree locks are retried quietly with a 5-second backoff.
- Hosts can opt a Git worktree out by creating the local `pi-pipeline-no-auto` marker at `git rev-parse --git-path pi-pipeline-no-auto`. This skips after-agent execution; status, manual runs, approvals, and other worktrees are unchanged.
- A new agent turn disarms automatic scheduling until that turn settles, but does not cancel an ongoing run. `/pipeline cancel` cancels the current run and disarms scheduling until the next settled turn.
- Automatic selection, approval, source snapshots and persisted results are rechecked under the worktree lock, preventing duplicate execution across sessions. Source changes since the quiet snapshot defer execution.
- Shutdown/reload/session replacement cancels work, waits for cleanup and removes all polling/scheduling timers; late async reads cannot resurrect the widget. Non-UI/print sessions have no widget or automatic scheduler; approved manual tools remain usable.
