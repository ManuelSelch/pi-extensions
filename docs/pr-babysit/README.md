# PR babysitter

`/pr-babysit` watches the open PRs of the repository in Pi's current directory and fixes
merge conflicts and failed CI with a headless `pi -p` run.

## Commands

- `/pr-babysit start [minutes]`: poll every 5 minutes (or the given interval).
- `/pr-babysit once`: one pass in the background.
- `/pr-babysit stop`, `/pr-babysit status`. Stops on session shutdown and reload.

## What it does

- Lists open PRs with `gh pr list`; skips drafts, forks, healthy and pending PRs.
- Per PR needing work: detached worktree in `~/.worktrees/<repo>/pr-babysit-<N>`, merges
  `origin/<base>`, then runs `pi -p --no-session` with the conflict or the failed CI log.
- The child must commit, run the repo's checks and end with `BABYSIT_RESULT: fixed`.
- Pushes `HEAD:refs/heads/<branch>` with a plain push only when the child reports success,
  the worktree is clean and the new HEAD descends from the PR head. Never force-pushes.
- Each head commit is attempted once; at most 2 attempts in a row on its own pushes.
- Failures leave the worktree for inspection; child output goes to
  `~/.pi/agent/pr-babysit/logs/`.

## Limits

- Attempt memory is per session; a restart retries current heads once.
- Pushes to every open, non-draft PR branch, including teammates'.
