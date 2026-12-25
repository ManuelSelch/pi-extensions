const MIN_RESULT = 2_000;
const MIN_SAVING = 12_000;
const FUTURE_REQUESTS = 8;
const bytesAsTokens = value => Math.ceil((JSON.stringify(value)?.length ?? 0) / 4);

function evaluate(savedTokens, totalTokens, inputRate, readRate) {
  if (savedTokens < MIN_SAVING) return undefined;
  // Allow for a complete cache miss on what remains. This Codex transport
  // reported misses as ordinary input, not a separately priced cache write.
  const rebuildTokens = Math.max(0, totalTokens - savedTokens);
  const breakEven = Math.ceil(rebuildTokens * (inputRate - readRate) / (savedTokens * readRate));
  if (breakEven >= FUTURE_REQUESTS) return undefined;
  return { savedTokens, rebuildTokens, breakEven };
}

export function planCodexEdit(lines, rates, estimatedPromptTokens) {
  const { input: inputRate, cacheRead: readRate } = rates ?? {};
  if (!Number.isFinite(readRate) || !Number.isFinite(inputRate) || readRate <= 0 || inputRate <= readRate) return undefined;
  const measured = [...lines.values()].map(line => ({ id: line.id, role: line.role, tokens: bytesAsTokens(line.content) }));
  const totalTokens = Math.max(measured.reduce((sum, line) => sum + line.tokens, 18_000), estimatedPromptTokens ?? 0);
  const targets = measured.filter(line => line.role === 'toolResult' && line.tokens >= MIN_RESULT)
    .sort((a, b) => b.tokens - a.tokens).slice(0, 12);
  const estimate = evaluate(targets.reduce((sum, line) => sum + line.tokens, 0), totalTokens, inputRate, readRate);
  return estimate && { ...estimate, targets, totalTokens, inputRate, readRate, futureRequests: FUTURE_REQUESTS };
}

export function approveCodexEdit(plan, changes) {
  if (!plan || !changes.length) return undefined;
  const targets = new Map(plan.targets.map(target => [target.id, target.tokens]));
  let saved = 0;
  for (const change of changes) {
    const before = targets.get(change.targetId);
    if (!before) return undefined;
    saved += before - bytesAsTokens(change.replacement?.content);
    targets.delete(change.targetId);
  }
  return evaluate(saved, plan.totalTokens, plan.inputRate, plan.readRate);
}

export const codexPrompt = 'When a Palimpsest note nominates obsolete tool results, you may shorten the future context by removing only those JSONL entries, in one batch. Keep earlier decisions and useful results. Without a nomination, do not inspect or edit the context file.';

export const warmupPrompt = 'Reply with READY only. Do not call tools, edit files, or change the prior conversation. This is a cache warmup; the actual task follows.';

export function codexNote(file, plan) {
  return [
    '[palimpsest] These large earlier tool results may be removable as one batch:',
    ...plan.targets.map(({ id, tokens }) => `- ${id}: about ${tokens.toLocaleString('en-US')} tokens`),
    `If the history already visible to you establishes that these results are obsolete, use your first tool call to filter their IDs out of ${file} in one batch. The script should read the JSONL, remove only the selected lines, and write it back without printing any result contents.`,
    'Do not make a separate inspection call: it would carry the whole prompt again before the edit. If you are unsure, skip pruning and work on the task. Keep all earlier user decisions and any results the task still depends on. Small edits are rejected.',
  ].join('\n');
}
