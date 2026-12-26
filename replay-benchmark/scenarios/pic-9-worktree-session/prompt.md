# PIC-9: Keep only the moved worktree conversation active

When I move an existing Pi Chat conversation into a new Git worktree, the conversation should continue there as a fork. The saved source conversation should stay available in archived history but should no longer look like a second active conversation.

Archive the source only after the destination session is ready. If opening it fails, leave the original available and unarchived; a successful retry should reuse the checkout and archive the original. Moving an unsaved conversation must not try to archive a nonexistent history file. Starting a separate blank worktree conversation from an existing chat must leave the original alone.

Use the existing worktree flow. Do not start or connect to a live Pi Chat host.
