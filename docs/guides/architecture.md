# Guides runtime

## Boundaries

- [Entry point](../../pi-guides/index.ts): wire native commands, trusted discovery, base prompt injection and append-only session messages.
- [Domain configuration](../../pi-guides/domain/config.ts): validate generic guide declarations, merge fields with provenance, preserve configuration order, apply session enablement and stage draft patches.
- [Activation protocol](../../pi-guides/domain/protocol.ts): generic ownership/delegation contract and transition formatting; contains no guide-specific workflow content.
- [Controller](../../pi-guides/app/controller.ts): coordinate configuration/resources, effective inspection and selector drafts; remember the last native discovery submission for this runtime.
- [Store](../../pi-guides/infra/store.ts): read only installed global/trusted-project configuration, anchor paths to declarations, read resources and write minimal conflict-checked patches.
- [Selector](../../pi-guides/ui/containers/selection.ts): native selection loop over configured names. No built-in guide registry or ordering exceptions.
- Guide content: user-owned global/project configuration and referenced prompt/skill files. No repository templates or default content are loaded or bundled; tests use self-contained synthetic fixtures.

## Ownership and lifetime

- Global/project JSON owns names, resource associations, order and persistent enablement; missing configuration resolves to no guides.
- At each run, the system guides section contains a generic delegation contract plus enabled base guide blocks. The contract remains even when no guide is enabled, so later activation is delegated from the outset.
- Every enabled guide has its own named block, including promptless/skills-only guides. Shared prompt files retain separate ownership blocks; native skill paths are deduplicated.
- Session editing waits for idle before reconstructing branch state and before delivery, so pending streaming messages cannot be missed by a subsequent Restore.
- Session Save appends `guides-session` messages with `guide-state-update` blocks and structured `changes` metadata. Enabled updates carry current content; disabled updates withdraw only their guide's requirements. Restore explicitly releases model-facing session ownership, supplies the current inherited snapshot, and records null values to remove metadata overrides. Future base configuration changes then apply without another session toggle.
- Session metadata follows the active branch and is reconstructed on each command. Effective-state resolution drives status, preview and session selection, but not base prompt injection or native skill discovery.
- Session updates leave the existing system contribution and message prefix intact. Content/configuration edits intentionally refresh the base contribution; provider cache hits are not guaranteed.
- Native discovery runs only at startup/reload. Session activation controls instruction requirements, not the available native skill registry. Already-read content remains in history.
- Resource errors produce explicit diagnostics instead of partial or last-good instructions. Filesystem writes retain locking, conflict detection and atomic rename.

## Evidence

- [Domain tests](../../pi-guides/tests/domain/config.test.cjs): arbitrary names, order, inheritance, effective state and ownership blocks.
- [Store tests](../../pi-guides/tests/infra/store.test.cjs): no-template operation, installed configuration, trusted paths, shared ownership and atomic writes.
- [Session scenarios](../../pi-guides/tests/integration/session-guides.test.cjs): activation/deactivation, Restore, inspection, all-off activation and branch isolation.
- [Native driver](../../pi-guides/tests/integration/support/native-session.mjs): real SDK transcript delivery and prefix checks with a fake model stream, not model-obedience evidence.
