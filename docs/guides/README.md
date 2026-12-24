# pi-guides

- Generic instruction loader, resolver and native selector; no workflow execution, built-in guide names or mandatory content templates.
- Implementation lives in [pi-guides/](../../pi-guides/). Guide configuration, prompts and skills are user-owned installed files; no starter content is bundled.

## Commands

- `/guides project`: stage project enablement changes, then Save or Cancel. Restore removes local enabled fields, preserving prompt/skill mappings. Escape writes nothing.
- `/guides global`: edit global enablement without project/session overrides.
- `/guides session`: wait until idle, then append session-only state updates, with current instructions when enabling. Restore explicitly releases session ownership back to project/global configuration, including later configuration changes. No configuration files change and no agent turn is started.
- `/guides status`: inspect effective project plus session enablement, paths, configured skills and last-submitted discovery paths. Paths abbreviate the home directory as `~`.
- `/guides preview`: show effective enabled guide blocks, including skill ownership paths, not skill bodies or the generic delegation protocol. This is not the unchanged initial system contribution after session toggles.
- Bare `/guides` reports usage. Editing uses native TUI/RPC dialogs; headless sessions can load guides but cannot edit through the popup.

## Configuration

- Read `<agent-dir>/guides.json`, then trusted `<session-cwd>/.pi/guides.json`. No Git-root or ancestor lookup, version field or legacy fallback.
- Missing configuration means no guides. Nothing is installed, migrated or written at startup. Create your own `guides.json` and referenced Markdown/skill files; see the example below.
- Names start with a lowercase letter and contain lowercase letters, digits and hyphens; `constructor` and `prototype` are reserved.
- Guide order follows global `steps` declaration order, then project-only names. Overrides preserve an existing name's position; no special `preview` ordering.
- Fields inherit independently, global → project → session enablement. Undeclared fields default to `enabled: false`, `prompt: null`, `skills: []`.
- `false` disables, `prompt: null` selects no prompt, and `skills: []` selects no skills. Skill lists replace rather than concatenate.
- Paths resolve relative to the declaring JSON file; absolute paths are accepted. Skills must name readable `SKILL.md` files. No shell/environment interpolation occurs.
- JSON/Markdown edits manage resources; selectors change only enablement. Unknown unrelated JSON fields survive writes.

```json
{
  "steps": {
    "review": {
      "enabled": true,
      "prompt": "guides/prompts/review.md",
      "skills": []
    }
  }
}
```

## Session activation and cache behavior

- A stable generic system contract identifies named guide blocks as conditional instructions and delegates subsequent activation changes to `guides-session` messages containing `guide-state-update` blocks.
- Session toggles append model-visible, UI-hidden updates. They do not rewrite the initial system guide contribution. Latest updates supersede earlier state for that guide; enabling includes its current named block and skill ownership.
- Disabling withdraws that guide's requirements, not independently applicable instructions or explicit requests for the activity. It cannot revoke higher-priority rules imposed elsewhere.
- State is reconstructed from the active session branch; abandoned branches do not contribute. Status, preview and the session selector share effective-state resolution.
- Global/project configuration and prompt-file edits still refresh the base system contribution at the next agent run. Cache-prefix preservation applies to session toggles, not arbitrary content/configuration edits or provider caching guarantees.
- Skills are discovered only at startup or `/reload`, independently of session toggles. Enabling a previously undiscovered skill does not register it dynamically. Discovery/advertising is availability, not a workflow mandate.
- Existing history cannot be erased. Reload/start a fresh session to adopt the new delegation protocol cleanly; older unscoped instructions or independently discovered skills can still conflict. Model obedience is not guaranteed by structural tests.

## Safety and verification

- Untrusted project configuration is ignored; project edits require trust. Invalid settings or unreadable enabled resources report responsible paths, never silently fall back to bundled content.
- Writes use an exclusive adjacent `.lock` directory, conflict checks, a same-directory temporary file and atomic rename. After a crash, verify no writer remains before removing a stale lock. Do not edit JSON while saving its popup.
- Architecture: [runtime boundaries](architecture.md). Historical contracts: [requirements](REQUIREMENTS.md), [design](DESIGN.md). Personal migration record: [migration](MIGRATION.md).
- Final checks use Pi pipeline suites `pi-guides`, `tests` and `typecheck`. The required native prefix test uses the SDK installed by `npm ci`; set `PI_GUIDES_SDK_ENTRIES` to test other SDK entries (the prefix test uses the first entry).
- Native SDK tests use isolated temporary directories and a fake model stream. They check payload delivery and prefix preservation, not live model compliance or cache-hit billing.
