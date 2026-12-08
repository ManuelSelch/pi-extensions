/** Stable delegation contract, separate from user-authored guide content. */
export const guideProtocol = `## Guide instruction protocol
- Named guide blocks (a guide tag with an id attribute) are optional guide instructions, not unconditional rules. Only enabled guides impose requirements, including workflows and guide-owned skill requirements.
- Blocks in the current guides system contribution are enabled initially; absent guides are disabled initially.
- The extension sends guides-session messages containing <guide-state-update> blocks. These updates supersede earlier guide state for the named guide, including its initial system contribution. Apply updates in conversation order; the latest update wins until another update or Restore.
- Restore explicitly clears the session override and returns control to current base configuration. Later base system contributions control that guide without another session toggle; any instructions included with Restore are a current snapshot, not a new session override.
- A disabled guide imposes no requirements: do not enforce its previous guide instructions or guide-owned workflow/skill requirements merely because they remain in conversation history. Disabling does not prohibit the activity when independently requested.
- Enabling a guide supplies its current named instruction block. Any skills listed inside it belong to that guide; their requirements apply only while it is enabled. Skill availability alone is not an instruction to use it.
- Independently applicable instructions remain unchanged. Guide updates cannot revoke requirements imposed outside that guide.
- Preserve the current guide states and their ownership when summarizing or compacting the conversation.`;

export function guideTransition(step: string, enabled: boolean, instructions = "", restore = false): string {
 const state = enabled ? "enabled" : "disabled";
 const update = restore
  ? `Guide state update: \`${step}\` follows configured enablement again (currently ${state}).\nSession override cleared, including earlier session activation/deactivation updates. Later base system contributions supersede this snapshot.`
  : `Guide state update: \`${step}\` is ${state} for this session.`;
 const requirements = enabled
  ? `Its guide block and guide-owned workflow/skill requirements are currently active.\n\n${instructions}`
  : `Its guide block and guide-owned workflow/skill requirements are ${restore ? "currently inactive" : "inactive until re-enabled"}. Do not enforce earlier instructions from this guide.`;
 return `<guide-state-update>\n${update}\n${requirements}\nIndependently applicable instructions remain unchanged.\n</guide-state-update>`;
}
