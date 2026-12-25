import { cpSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Apply a narrow experiment patch to an isolated copy. The installed package,
// original license, snapshot/diff implementation, and non-Codex path stay intact.
export function patchLocal(source, destination) {
  const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
  if (version !== '0.2.0') throw new Error(`Expected Palimpsest 0.2.0; found ${version}`);
  cpSync(source, destination, { recursive: true, errorOnExist: true, force: false });
  const index = join(destination, 'src', 'index.ts');
  copyFileSync(new URL('./codex-policy.mjs', import.meta.url), join(destination, 'src', 'codex-policy.mjs'));
  let content = readFileSync(index, 'utf8');
  const replace = (before, after) => {
    if (content.split(before).length !== 2) throw new Error(`Palimpsest patch anchor changed: ${before}`);
    content = content.replace(before, () => after);
  };
  replace('export const PROMPT', `import { approveCodexEdit, codexNote, codexPrompt, planCodexEdit, warmupPrompt } from './codex-policy.mjs';

export const PROMPT`);
  replace('let edited = false;', `let edited = false;
\tlet codexPlan: ReturnType<typeof planCodexEdit>;
\tconst mode = process.env.PI_PALIMPSEST_EXPERIMENT;
\tconst observe = mode === 'observe';
\tconst noNote = mode === 'probe-baseline' || mode === 'probe-status';
\tconst noStatus = mode === 'probe-baseline' || mode === 'probe-note';
\tconst runWithStatus = mode === 'probe-status' || mode === 'probe-full';
\tconst isCodex = (ctx: ExtensionContext) => ctx.model?.api === 'openai-codex-responses';`);
  replace('event.systemPromptOptions.sections.palimpsest = PROMPT;', `if (isCodex(ctx)) {
\t\t\tif (!observe) event.systemPromptOptions.sections.palimpsest = mode?.startsWith('probe-') ? PROMPT : codexPrompt;
\t\t\tcodexPlan = undefined;
\t\t\tif (noNote || event.messageType !== 'user' || event.prompt.trim() === warmupPrompt) return;
\t\t\tcodexPlan = planCodexEdit(snapshotOf(ctx.sessionManager.buildSessionProjection().entries).lines, ctx.model?.cost, ctx.getContextUsage()?.tokens);
\t\t\tconsole.error('[codex-policy]', JSON.stringify({ observe, plan: codexPlan ?? null }));
\t\t\tif (!observe && codexPlan) return { message: { customType: 'palimpsest', content: codexNote(contextFile(ctx), codexPlan), display: false } };
\t\t\treturn;
\t\t}
\t\tevent.systemPromptOptions.sections.palimpsest = PROMPT;`);
  replace('pi.on("context", async (event, ctx) => {', `pi.on("context", async (event, ctx) => {
\t\tif ((observe || noStatus) && isCodex(ctx)) return;`);
  replace('pi.on("turn_end", async (event, ctx) => {', `pi.on("turn_end", async (event, ctx) => {
\t\tif ((observe || noStatus) && isCodex(ctx)) return;`);
  replace('if (edit.changes.length > 0) inverse = edit.inverse;\n\t\t\tdrafts.push(...edit.changes);\n\t\t\treport.push(...edit.report);', `const allowed = !isCodex(ctx) || approveCodexEdit(codexPlan, edit.changes);
\t\t\tif (allowed || !edit.changes.length) {
\t\t\t\tif (edit.changes.length > 0) {
\t\t\t\t\tinverse = edit.inverse;
\t\t\t\t\tcodexPlan = undefined;
\t\t\t\t}
\t\t\t\tdrafts.push(...edit.changes);
\t\t\t\treport.push(...edit.report);
\t\t\t} else {
\t\t\t\treport.push('Applied nothing: keep edits within the nominated tool results and remove enough in one batch to pay for a cache miss.');
\t\t\t}`);
  replace('return { messages: inToolResults(event.messages) };', `if (isCodex(ctx) && !runWithStatus) return;
\t\treturn { messages: inToolResults(event.messages) };`);
  replace('edited = drafts.length > 0;', `edited = drafts.length > 0;
\t\tif (isCodex(ctx) && !runWithStatus) {
\t\t\tif (report.length > 0) console.error('[codex-policy-result]', JSON.stringify({ edits: drafts.length }));
\t\t\treturn drafts.length ? { entries: [...event.entries, ...drafts] } : undefined;
\t\t}`);
  writeFileSync(index, content);
  return index;
}
