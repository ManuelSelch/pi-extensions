import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replay } from '../../app/replay.ts';
import { warmupPrompt } from './codex-policy.mjs';
import { prepare } from './fixture.mjs';
import { patchLocal } from './patch-local.mjs';

const args = process.argv.slice(2);
if (new Set(args).size !== args.length || args.some(arg => !['--prepare-only', '--reverse', '--candidate-only'].includes(arg))) {
  console.error('Usage: node replay-benchmark/scenarios/dispatch-long-context/run-codex.mjs [--prepare-only] [--reverse] [--candidate-only]');
  process.exit(2);
}
const results = fileURLToPath(new URL('../../../../private-replay-results/', import.meta.url));
mkdirSync(results, { recursive: true, mode: 0o700 });
const fixture = join(results, 'dispatch-long-context-v1-fixture');
if (!existsSync(fixture)) prepare(fixture, results);
const experiment = mkdtempSync(join(results, 'codex-policy-experiment-'));
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(join(experiment, file), value, { flag: 'wx', mode: 0o600 });
const writeJson = (file, value) => write(file, `${JSON.stringify(value, null, 2)}\n`);
const baseline = readJson(join(results, 'normal-pi.json'));
const stock = readJson(join(results, 'normal-pi-palimpsest.json'));
const extra = stock.command.slice(baseline.command.length);
if (JSON.stringify(stock.command.slice(0, baseline.command.length)) !== JSON.stringify(baseline.command)
    || extra.length !== 2 || extra[0] !== '-e' || !extra[1].endsWith('pi-palimpsest/src/index.ts')) {
  throw new Error('Expected the same local Pi profiles, with only the stock Palimpsest extension added to the candidate.');
}
const patched = patchLocal(dirname(dirname(resolve(results, extra[1]))), join(experiment, 'palimpsest'));
const original = readJson(join(fixture, 'scenario.json'));
const seed = join(fixture, original.seedSession);
const seedIds = new Set(readFileSync(seed, 'utf8').trim().split('\n').slice(1).map(line => JSON.parse(line).id));
const prompts = [original.prompt, ...original.followUps].map(file => resolve(fixture, file));
const profiles = [
  ['baseline', baseline.command],
  ['observe', [...baseline.command, '-e', patched]],
  ['candidate', [...baseline.command, '-e', patched]],
];
write('warmup.md', `${warmupPrompt}\n`);
for (const [mode, command] of profiles) writeJson(`${mode}.json`, { id: mode, command });
for (const condition of ['cold', 'warm']) {
  const [prompt, ...followUps] = condition === 'warm' ? [join(experiment, 'warmup.md'), ...prompts] : prompts;
  writeJson(`${condition}.json`, {
    ...original, id: `dispatch-codex-${condition}-v1`, repository: resolve(fixture, original.repository),
    seedSession: seed, prompt, followUps,
    checks: original.checks.map(check => ({ ...check, command: check.command.map(a => a.replaceAll('{fixtureDir}', () => fixture)) })),
  });
}
console.error(`Experiment: ${experiment}`);
if (args.includes('--prepare-only')) process.exit(0);

async function trace(run) {
  const requests = [];
  let phase = 0;
  let seedEdits = 0;
  for await (const line of createInterface({ input: createReadStream(join(run.artifactDir, 'events.jsonl')), crlfDelay: Infinity })) {
    try {
      const event = JSON.parse(line);
      if (event.type === 'agent_settled') phase++;
      if (event.type === 'entry_appended' && event.entry?.type === 'context_edit' && seedIds.has(event.entry.targetId)) seedEdits++;
      if (event.type === 'message_end' && event.message?.role === 'assistant' && event.message.usage) {
        const { input, cacheRead, cacheWrite, output } = event.message.usage;
        requests.push({ phase, input, cacheRead, cacheWrite, output });
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  return { requests, seedEdits };
}

const outcomes = [];
const reverse = args.includes('--reverse');
const selectedProfiles = args.includes('--candidate-only') ? profiles.filter(([mode]) => mode === 'candidate') : profiles;
const conditions = reverse ? ['warm', 'cold'] : ['cold', 'warm'];
for (const condition of conditions) {
  const cold = condition === 'cold';
  const order = cold === !reverse ? selectedProfiles : [...selectedProfiles].reverse();
  for (const [mode] of order) {
    console.error(`Running ${condition}/${mode}…`);
    process.env.PI_PALIMPSEST_EXPERIMENT = mode;
    const run = await replay(join(experiment, `${condition}.json`), join(experiment, `${mode}.json`), results);
    const { requests, seedEdits } = existsSync(join(run.artifactDir, 'events.jsonl')) ? await trace(run) : { requests: [], seedEdits: null };
    const measured = run.phases?.slice(cold ? 0 : 1) ?? [];
    const [first, ...later] = requests.filter(request => request.phase >= (cold ? 0 : 1));
    const promptTokens = request => request.input + request.cacheRead + request.cacheWrite;
    const firstPromptTokens = first && promptTokens(first);
    const costs = measured.map(phase => phase.usage?.estimatedCostUsd);
    const totals = measured.map(phase => phase.usage?.totalPromptTokens);
    const totalPromptTokens = totals.length === 3 && totals.every(total => total != null) ? totals.reduce((a, b) => a + b, 0) : null;
    const averagePromptTokensAfterFirst = totalPromptTokens != null && later.length
      ? later.reduce((sum, request) => sum + promptTokens(request), 0) / later.length : null;
    const valid = run.outcome === 'passed' && measured.length === 3 && firstPromptTokens >= 220_000 && firstPromptTokens <= 260_000
      && (cold || first.cacheRead / firstPromptTokens >= 0.8);
    const outcome = {
      condition, mode, valid, outcome: run.outcome, firstPromptTokens, firstCacheRead: first?.cacheRead,
      totalPromptTokens, averagePromptTokensAfterFirst,
      estimatedCostUsd: costs.length === 3 && costs.every(cost => cost != null) ? costs.reduce((a, b) => a + b, 0) : null,
      measuredMs: measured.length === 3 && measured.every(p => p.elapsedMs != null) ? measured.reduce((ms, p) => ms + p.elapsedMs, 0) : null,
      seedEdits, usage: run.usage, phases: run.phases, requests, report: join(run.artifactDir, 'result.json'),
    };
    writeJson(`${condition}-${mode}.result.json`, outcome);
    outcomes.push(outcome);
    console.error(`${condition}/${mode}: ${run.outcome}, measured $${outcome.estimatedCostUsd?.toFixed(3) ?? 'unknown'}, seed edits ${seedEdits}, valid ${valid}`);
  }
}
writeJson('comparison.json', outcomes);
console.log(join(experiment, 'comparison.json'));
process.exitCode = outcomes.every(outcome => outcome.valid) ? 0 : 1;
