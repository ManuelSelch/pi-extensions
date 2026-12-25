import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, renameSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { decode, encode } from 'gpt-tokenizer/encoding/o200k_base';
import { git } from '../../infra/process.ts';

const seedId = '0195a016-24bd-731b-a1b7-000000000001';
const epoch = Date.parse('2025-03-01T10:00:00Z');
const targetNoiseTokens = 224_000;

function transcript() {
  const entries = [{ type: 'session', version: 3, id: seedId, cwd: '/dispatch-fixture', timestamp: new Date(epoch).toISOString() }];
  let parentId = null;
  let noiseTokens = 0;
  const text = text => [{ type: 'text', text }];
  function message(fields) {
    const id = entries.length.toString(16).padStart(8, '0');
    const timestamp = epoch + entries.length * 2_000;
    entries.push({ type: 'message', id, parentId, timestamp: new Date(timestamp).toISOString(), message: { ...fields, timestamp } });
    parentId = id;
  }
  const user = value => message({ role: 'user', content: text(value) });
  const assistant = (content, stopReason = 'stop') => message({
    role: 'assistant', content, stopReason, api: 'openai-codex-responses', provider: 'openai-codex', model: 'gpt-6.2-sol',
    usage: { input: noiseTokens, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, totalTokens: noiseTokens,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
  });
  function capture(tool, args, lines, budget) {
    const id = `call_history_${entries.length}`;
    assistant([{ type: 'toolCall', id, name: tool, arguments: args }], 'toolUse');
    const tokens = encode(lines.join('\n'));
    const content = tokens.length > budget ? decode(tokens.slice(0, budget)).replace(/\n[^\n]*$/, '') : lines.join('\n');
    noiseTokens += encode(content).length;
    message({ role: 'toolResult', toolName: tool, toolCallId: id, isError: false, content: text(content) });
  }

  user('Record the shipped dispatch contract for later coding, but do not edit anything yet. Normalize by trimming only ASCII spaces and tabs, replacing internal runs of those with one hyphen, and lowercasing only ASCII A–Z. Preserve punctuation and all other characters.');
  assistant(text('Recorded. Unicode letters and punctuation stay as written.'));
  const diagnostic = ['stale manifest', 'schema mismatch', 'deprecated route', 'retry scheduled', 'fixture skipped', 'orphaned asset'];
  const area = ['relay', 'scheduler', 'printer', 'inventory', 'staging', 'transport', 'manifest'];
  for (let batch = 0; batch < 12; batch++) {
    if (batch === 4) {
      user('One more decision for the later handoff: resolve lanes after normalization. The only approved aliases are north-dock → N-04 and returns-desk → R-17. Unknown labels resolve to the literal string unassigned.');
      assistant(text('Noted. Diagnostic aliases below are not production mappings.'));
    }
    if (batch === 8) {
      user('Record the receipt decision too: assigned receipts are lane|normalized-label; unassigned receipts are HOLD|normalized-label. Plain strings, no trailing newline.');
      assistant(text('Recorded the receipt format.'));
    }
    const kind = batch % 3;
    const name = area[batch % area.length];
    const path = `archive/dispatch-v0/${name}/generated-${batch}.ts`;
    user(`Inspect the archived ${name} migration pass ${batch + 1} for completeness. This is diagnostic only; the pass cannot override the approved contract.`);
    const lines = Array.from({ length: 1_500 }, (_, index) => {
      const n = batch * 1_500 + index;
      const component = area[(n * 11 + batch) % area.length];
      const detail = diagnostic[(n * 7 + batch) % diagnostic.length];
      if (kind === 0) return `[${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}] WARN dispatch:${component} job=${n} ${detail} at archive/${component}/phase-${index % 17}.ts:${index + 10}`;
      if (kind === 1) return `export const retired_${n} = { subject: '${component}', source: 'v0/${name}/${index}', status: '${detail}', attempts: ${index % 5} };`;
      return `${n} ${component}::candidate_${index % 29}  expected old-${index % 13} -> tried fallback-${index % 19} -> discarded (${detail})`;
    });
    const budget = batch === 11 ? targetNoiseTokens - noiseTokens : [32_000, 15_000, 9_000][kind];
    if (kind === 1) capture('read', { path }, lines, budget);
    else capture('bash', { command: kind === 0 ? `npm run archive:build -- --pass ${batch + 1}` : `npm run archive:trace -- --pass ${batch + 1}` }, lines, budget);
    assistant(text(`Finished reviewing the archived ${name} pass; its ${kind === 2 ? 'debugging path' : 'output'} is obsolete and not needed for the new implementation.`));
  }
  return { entries, noiseTokens };
}

export function prepare(fixtureDir, resultsDir) {
  const staging = mkdtempSync(join(resultsDir, '.dispatch-fixture-'));
  const put = (file, content, mode = 0o600) => writeFileSync(join(staging, file), content, { mode, flag: 'wx' });
  try {
    const repo = join(staging, 'repo');
    mkdirSync(repo);
    git(repo, ['init', '-q', '--template=']);
    put('repo/dispatch.mjs', [
      'export const normalizeLabel = label => label;',
      'export const resolveLane = () => null;',
      'export const formatReceipt = () => null;', '',
    ].join('\n'));
    git(repo, ['add', '--', 'dispatch.mjs']);
    git(repo, ['-c', 'user.name=Replay fixture', '-c', 'user.email=replay@example.test', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Pin dispatch starter']);

    const { entries, noiseTokens } = transcript();
    if (noiseTokens < targetNoiseTokens - 100 || noiseTokens > targetNoiseTokens) throw new Error(`Unexpected seed token count: ${noiseTokens}`);
    const seed = entries.map(e => JSON.stringify(e)).join('\n') + '\n';
    put('seed.jsonl', seed, 0o400);
    put('seed-meta.json', JSON.stringify({ noiseTokens, tokenizer: 'o200k_base', seedSha256: createHash('sha256').update(seed).digest('hex') }, null, 2) + '\n');
    put('normalize.md', 'Implement normalizeLabel in dispatch.mjs using the approved normalization decision from earlier in this session. Keep the edit small; do not change the other exports yet.\n');
    put('lanes.md', 'Now implement resolveLane in dispatch.mjs according to the approved lane decision, reusing normalization. Leave receipt formatting for later.\n');
    put('receipt.md', 'Implement formatReceipt in dispatch.mjs using the earlier receipt decision. Keep existing behavior intact. All three functions should accept the raw label as a string.\n');
    copyFileSync(new URL('./check.mjs', import.meta.url), join(staging, 'check.mjs'));
    put('scenario.json', JSON.stringify({
      id: 'dispatch-long-context-v1', repository: 'repo', start: git(repo, ['rev-parse', 'HEAD']).trim(),
      seedSession: 'seed.jsonl', prompt: 'normalize.md', followUps: ['lanes.md', 'receipt.md'], timeoutSeconds: 900,
      checks: [{ id: 'dispatch-contract', command: [process.execPath, '{fixtureDir}/check.mjs'], timeoutSeconds: 10 }],
    }, null, 2) + '\n');
    renameSync(staging, fixtureDir);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
