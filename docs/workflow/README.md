# Workflow

## Use
- `/workflow project` opens the project selection popup: select a row to toggle it, then Save. Cancel/Escape writes nothing. Bare `/workflow` reports usage without opening a popup or writing configuration.
- `/workflow session` stages session-only overrides. Save appends a model-visible, UI-hidden message announcing each change and including newly enabled instructions. Restore returns to inherited project settings. Overrides follow the active session branch and do not modify configuration files.
- `/workflow global` edits global defaults without project overrides.
- `/workflow status` shows settings, resource paths, and pending skill discovery, without source annotations or informational footer text. Popup and status paths use `~` for the home directory.
- `/workflow preview` shows exactly the workflow prompt contribution, not full skill bodies.
- Project popup: Restore removes local enabled fields without deleting custom prompts/skills; changes are staged until Save.

The shipped [workflow.default.json](../../workflow/workflow.default.json) defines the four built-in steps (`mock`, `scenario`, `commit`, `preview`), their enabled states, prompt paths, and skill mappings. Additional steps can be declared in global or trusted project configuration without changing extension code. Settings persist to `<agent-dir>/workflow.json` and `<session-cwd>/.pi/workflow.json`. There is no version field, ancestor lookup, or Git-root lookup. Project configuration requires project trust. Scope is shown in the popup title.

## Setup / personal migration
The extension does not create or move personal files on startup. Until setup is approved and applied, the defaults refer to missing personal assets; `/workflow project` is usable, but injection/discovery report these paths as unavailable. The local installation was migrated with explicit approval; see [the migration record](MIGRATION.md#local-installation). See the source checklist in [MIGRATION.md](MIGRATION.md). For a new installation, copy [workflow.default.json](../../workflow/workflow.default.json) to `<agent-dir>/workflow.json`; preserve existing settings rather than overwriting a configured installation. The repository's prompt templates are under [workflow/assets/prompts](../../workflow/assets/prompts/), including the independent scenario-approval gate; install editable copies under `<agent-dir>/workflow/prompts/`. Managed skills belong under `<agent-dir>/workflow/skills/`, not normally scanned skill directories.

Default managed skill paths (relative to `<agent-dir>/workflow/skills/`):
- mock: `mockup-first/SKILL.md`
- scenario: none
- commit: none
- preview: none

## Configure resources
Edit JSON and Markdown directly; the popup changes enablement only. Example global override:

```json
{
  "steps": {
    "mock": { "enabled": true, "prompt": "workflow/prompts/mock.md", "skills": ["workflow/skills/mockup-first/SKILL.md"] },
    "commit": { "enabled": false }
  }
}
```

Add a custom step under `steps`, for example `"agentation-watch": { "enabled": false, "prompt": "workflow/prompts/agentation-watch.md", "skills": [] }` in the global file. Names must start with a lowercase letter and contain only lowercase letters, digits, and hyphens; `constructor` and `prototype` are reserved. New steps default to disabled with no prompt or skills; they appear in the selector and can be overridden by projects. Order follows shipped defaults, then newly declared global steps, then newly declared project steps, with `preview` always last. The optional [Agentation watch prompt](../../workflow/assets/prompts/agentation-watch.md) can be copied to the configured global path. Enabling it supplies guidance; explicitly ask to watch when ready.

The optional [Kaneo task management prompt](../../workflow/assets/prompts/kaneo.md) can likewise be installed as a custom `kaneo` step. Enable it for projects where Kaneo should track the active task; it guides MCP use, progress updates, approval and verification reporting, and proposed backlog discoveries. It does not configure the Kaneo MCP server.

Omitted fields inherit (shipped JSON → global → explicit project values). The shipped file is a global installation template: its relative paths use `<agent-dir>`, so the same JSON also works when copied to global `workflow.json`. Missing or incomplete shipped defaults produce explicit errors, never a TypeScript fallback. `false` disables; `prompt: null` selects no prompt; `skills: []` selects no skills. Skill lists replace inherited lists. Relative paths are anchored to the file declaring them; absolute paths are accepted. Skills must name `SKILL.md` files. No shell/environment interpolation occurs. Unknown unrelated fields survive writes; malformed known fields are rejected.

## Visual feature handover
- The enabled [Preview workflow](../../workflow/assets/prompts/preview.md) instructs the agent to start or reuse a managed preview of the implemented app at task end, share the URL, and leave it running for review.
- It applies to visual features and UI changes only; preview failures must be reported. It does not authorize browser automation or replace tests/approval.
- Plan and Design are no longer built-in steps. Remove their entries from personal/project JSON to stop declaring them as custom steps; specialist skills remain available for explicit requests.

## Activation and limits
Project and global prompts refresh on the next agent run. Session changes append messages without altering the workflow system-prompt section. Skills are submitted through native Pi discovery at startup or `/reload`; session toggles do not alter discovered skills, and full bodies remain lazy-loaded. Native Pi diagnostics handle malformed skills and name collisions. Reload rebuilds available skills, but cannot erase instructions already read into the conversation: start a fresh session for a clean reset. Independently discovered copies, client-supplied instructions, and old memory mandates can still require disabled steps until migration removes them.

Native selection dialogs work in TUI and RPC; no custom terminal widget is used. Headless sessions still discover/inject, but cannot edit through a popup. Structured prompt sections are required; there is no full-system-prompt replacement fallback. Another extension forcing an opaque full prompt can supersede structured sections.

Writes use an exclusive adjacent `.lock` directory, conflict checks, a same-directory temporary file, and atomic rename. If a process crashes, verify no writer remains before manually removing the reported lock. Manual edits that ignore the lock still have a narrow final check/rename race; do not edit a file while saving its popup.

## Verification
Run `npm test -- workflow`, `npm run typecheck`, and `npm test`. Native integration tests use locally available SDK 1.0.2 and installed Pi 1.4.0 when present; set `PI_WORKFLOW_SDK_ENTRIES` to a path-delimited list of SDK `dist/index.js` files elsewhere. Fixtures use temporary agent/project directories and make no model calls.
