import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replay } from '../../app/replay.ts';
import { pinToolResult } from './cache-probe.mjs';
import { warmupPrompt } from './codex-policy.mjs';
import { prepare } from './fixture.mjs';
import { patchLocal } from './patch-local.mjs';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== '--prepare-only')) {
  console.error('Usage: node replay-benchmark/scenarios/dispatch-long-context/run-cache-probe.mjs [--prepare-only]');
  process.exit(2);
}
const agent = fileURLToPath(new URL('../../../../', import.meta.url));
const results = join(agent, 'private-replay-results');
mkdirSync(results, { recursive: true, mode: 0o700 });
const fixture = join(results, 'dispatch-long-context-v1-fixture');
if (!existsSync(fixture)) prepare(fixture, results);
const dir = mkdtempSync(join(results, 'codex-cache-probe-'));
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const put = (file, content) => writeFileSync(join(dir, file), content, { flag: 'wx', mode: 0o600 });
const putJson = (file, value) => put(file, `${JSON.stringify(value, null, 2)}\n`);
const lines = file => readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
const original = json(join(fixture, 'scenario.json'));
const seed = join(fixture, original.seedSession);
const checksum = createHash('sha256').update(readFileSync(seed)).digest('hex');
if (checksum !== json(join(fixture, 'seed-meta.json')).seedSha256) throw new Error('Frozen seed checksum mismatch');
const pins = lines(seed).map(line => pinToolResult(JSON.parse(line))).filter(Boolean);
if (pins.length !== 12) throw new Error('The cache probe requires the 12 approved synthetic diagnostic results');
const baseline = json(join(results, 'normal-pi.json'));
const stock = json(join(results, 'normal-pi-palimpsest.json'));
const extension = stock.command.at(-1);
if (!extension?.endsWith('pi-palimpsest/src/index.ts')) throw new Error('Cannot locate the installed Palimpsest package');
const patched = patchLocal(dirname(dirname(resolve(results, extension))), join(dir, 'palimpsest'));
const probe = fileURLToPath(new URL('./cache-probe.mjs', import.meta.url));
const managedVersion = join(agent, 'install/current-version');
if (existsSync(managedVersion)) {
  const version = readFileSync(managedVersion, 'utf8').trim();
  const transport = join(agent, 'install/releases', version, 'node_modules/@earendil-works/pi-ai/dist/api/openai-codex-responses.js');
  if (existsSync(transport)) process.env.PI_CODEX_PROBE_TRANSPORT = transport;
}
const command = [...baseline.command, '--no-mcp', '--tools', 'bench_cache_probe', '-e', patched, '-e', probe];
putJson('approved-synthetic-results.json', pins);
put('warmup.md', `${warmupPrompt}\n`);
put('probe.md', 'Call bench_cache_probe exactly once, then reply READY. Do not call other tools, inspect the transcript, or manually edit any files.\n');
const simple = {
  repository: resolve(fixture, original.repository), start: original.start, timeoutSeconds: 180,
  checks: [{ id: 'probe-marker', command: [process.execPath, '-e', "if (require('node:fs').readFileSync('probe.ok','utf8') !== 'OK\\n') process.exit(1)"], timeoutSeconds: 10 }],
};
putJson('warm.json', { ...simple, id: 'dispatch-cache-probe-warm', seedSession: seed, prompt: 'warmup.md', followUps: ['probe.md'] });
putJson('small.json', { ...simple, id: 'dispatch-cache-probe-small', prompt: 'probe.md' });
const control = ['control', 'probe-baseline'];
const batch = ['explicit-batch', 'probe-baseline'];
const variants = [control, ['note-only', 'probe-note'], ['status-only', 'probe-status'], ['note-and-status', 'probe-full'], ['fixed-candidate', 'candidate'], batch];
for (const [id] of variants) putJson(`${id}.json`, { id, command });
console.error(`Cache probe: ${dir}`);
if (args[0] === '--prepare-only') process.exit(0);

const resultsByMode = [];
for (const [size, modes] of [['small', [control, batch]], ['warm', variants]]) for (const [mode, policy] of modes) {
  if (size === 'warm' && resultsByMode.some(record => record.size === 'small' && !record.valid)) break;
  console.error(`Running ${size}/${mode}…`);
  process.env.PI_PALIMPSEST_EXPERIMENT = policy;
  if (mode === 'explicit-batch') process.env.PI_CODEX_PROBE_PINS = join(dir, 'approved-synthetic-results.json');
  else delete process.env.PI_CODEX_PROBE_PINS;
  const run = await replay(join(dir, `${size}.json`), join(dir, `${mode}.json`), results);
  const traces = lines(join(run.artifactDir, 'agent.stderr.log')).filter(line => line.startsWith('[cache-probe] '))
    .map(line => JSON.parse(line.slice('[cache-probe] '.length)));
  const requests = lines(join(run.artifactDir, 'events.jsonl')).map(line => JSON.parse(line))
    .filter(event => event.type === 'message_end' && event.message?.role === 'assistant').map(({ message }) => ({
      input: message.usage?.input, cacheRead: message.usage?.cacheRead, cacheWrite: message.usage?.cacheWrite,
      tools: message.content.filter(block => block.type === 'toolCall').map(block => block.name),
    }));
  const measured = requests.slice(size === 'warm' ? 1 : 0);
  const first = measured[0];
  const firstTotal = first && first.input + first.cacheRead + first.cacheWrite;
  const edits = run.usage?.contextEdits;
  const valid = run.outcome === 'passed' && measured.length === 2 && measured[0].tools.join() === 'bench_cache_probe' && !measured[1].tools.length
    && (size === 'warm' ? requests[0].tools.length === 0 && firstTotal >= 220_000 && firstTotal <= 260_000 && first.cacheRead >= firstTotal * .8 : firstTotal < 50_000)
    && edits === (mode === 'explicit-batch' && size === 'warm' ? pins.length : 0);
  const record = {
    size, mode, valid, outcome: run.outcome, contextEdits: edits, requests, traces,
    measured: size === 'warm' ? run.phases?.[1]?.usage : run.usage,
    report: join(run.artifactDir, 'result.json'),
  };
  putJson(`${size}-${mode}.result.json`, record);
  resultsByMode.push(record);
  console.error(`${size}/${mode}: ${run.outcome}, valid ${valid}, edits ${edits ?? 'unknown'}`);
}
putJson('comparison.json', resultsByMode);
console.log(join(dir, 'comparison.json'));
process.exitCode = resultsByMode.every(record => record.valid) ? 0 : 1;
