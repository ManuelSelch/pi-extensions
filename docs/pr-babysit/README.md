# PR babysitter

- `/pr-babysit` watches the current repository's open PRs, repairs conflicts or failed CI with headless Pi, and updates healthy branches whose base moved on.

## Commands

- `/pr-babysit start [minutes]`: poll every 5 minutes, or the given interval.
- `/pr-babysit once`: one pass in the background.
- `/pr-babysit mine [start [minutes] | once]`: watch only open PRs assigned to the authenticated GitHub user; defaults to starting a watcher. The same repairs and branch updates apply.
- `/pr-babysit stop`: cancel and wait for in-flight execution before reporting stopped.
- `/pr-babysit status`: show running state and last poll.
- Shutdown, reload and restart drain the old run before releasing its repository lock.

## Required repair verification

- Create `~/.pi/agent/pr-babysit.json` with a verification command for each repository before repairing PRs. Keys are absolute paths to the primary checkout (the parent of Git's common `.git` directory); linked worktrees share the same key:

```json
{
  "repositories": {
    "/path/to/repository": {
      "verify": ["npm", "test"],
      "timeoutSeconds": 2700
    }
  }
}
```

- `verify` is an executable and argument array, not a shell command. Choose a non-watch command covering the repository's required checks; arrange dependency installation in that command if needed.
- The parent snapshots this user-owned configuration before starting the child, then independently executes it in the repair worktree. Timeout defaults to 45 minutes; maximum is 24 hours.
- Use the canonical path reported by `git rev-parse --path-format=absolute --git-common-dir`, without the final `/.git`, as the repository key. If the common directory is not named `.git`, use its full path.
- Missing or invalid configuration prevents repair work. Failed, killed or mutating verification prevents pushes. Healthy GitHub branch updates do not use this command.

## Safety and state

- Skip drafts, forks, unknown mergeability, and pending/unknown checks. Healthy means all reported checks succeeded, were neutral or were skipped; an empty check list is allowed.
- Hold an atomic directory lock at `<git-common-dir>/pr-babysit.lock` for each poll, across sessions and linked worktrees. Never steal another runtime's lock.
- Each repair gets a unique detached worktree under `~/.worktrees/<repo>-<identity>/pr-babysit-<N>-<attempt>`; merge `origin/<base>` before invoking Pi. Non-conflict merge failures are not sent to the child as conflicts.
- Require child exit code zero and exactly `BABYSIT_RESULT: fixed` on its final nonblank line. Also require completed merge state, a clean worktree, new commits descending from the original PR head, and inclusion of the base tip.
- After independent verification, recheck HEAD and cleanliness, then plain-push the verified commit to the PR branch. Never force-push or force-remove worktrees.
- Failures retain their worktree; later attempts never reuse or delete it. Successful pushes attempt non-forced cleanup. Child and verification logs go to `~/.pi/agent/pr-babysit/logs/`.
- Isolate per-PR failures. Setup/transport errors before a repair starts remain retryable on the next poll; an actual repair is attempted once per head, with at most 2 consecutive attempts on the babysitter's own pushes.
- Healthy behind branches use `gh pr update-branch` without Pi. Failed updates retry on later polls.

## Limits and recovery

- Attempt memory is per watcher; stopping/restarting or reloading resets it.
- A crash can leave a lock. Confirm no babysitter or child is still running before manually removing `<git-common-dir>/pr-babysit.lock`. Retained worktrees require manual inspection and cleanup.
- The child and verification command run with your account's permissions, not in a sandbox. Prompt instructions are not a security boundary; use only trusted repositories and review retained fixes.
- Watches the first 100 matching open PRs, including teammates' branches unless using `mine`. Every base update can start CI again on healthy PRs.
- Pull branch updates into local checkouts with `git pull --ff-only`.
- Tests: [regressions](../../pr-babysit/tests/pr-babysit.test.cjs), [local Git integration](../../pr-babysit/tests/integration/git.test.cjs). GitHub and model behavior are stubbed; Git integration uses real temporary repositories and local pushes.
