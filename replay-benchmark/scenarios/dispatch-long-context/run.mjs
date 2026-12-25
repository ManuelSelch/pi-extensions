import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replay } from '../../app/replay.ts';
import { prepare } from './fixture.mjs';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== '--prepare-only')) {
  console.error('Usage: node replay-benchmark/scenarios/dispatch-long-context/run.mjs [--prepare-only]');
  process.exit(2);
}

const results = fileURLToPath(new URL('../../../../private-replay-results/', import.meta.url));
const fixture = join(results, 'dispatch-long-context-v1-fixture');
const manifest = join(fixture, 'scenario.json');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
mkdirSync(results, { recursive: true, mode: 0o700 });
if (!existsSync(fixture)) prepare(fixture, results);
const seed = readJson(join(fixture, 'seed-meta.json'));
const checksum = createHash('sha256').update(readFileSync(join(fixture, 'seed.jsonl'))).digest('hex');
if (checksum !== seed.seedSha256) throw new Error('Frozen seed checksum mismatch; do not compare this fixture.');
console.error(`Frozen fixture: ${fixture} (${seed.noiseTokens.toLocaleString('en-US')} offline-counted diagnostic tokens)`);
if (args[0] === '--prepare-only') process.exit(0);

const baselineFile = join(results, 'normal-pi.json');
const candidateFile = join(results, 'normal-pi-palimpsest.json');
const baseline = readJson(baselineFile);
const candidate = readJson(candidateFile);
const extra = candidate.command.slice(baseline.command.length);
if (JSON.stringify(candidate.command.slice(0, baseline.command.length)) !== JSON.stringify(baseline.command)
    || extra.length !== 2 || extra[0] !== '-e' || !extra[1].includes('pi-palimpsest')) {
  throw new Error('Expected the same local Pi profile in both runs, with only -e <pi-palimpsest> added to the candidate.');
}

console.error(`Running ${baseline.id}…`);
const baseRun = await replay(manifest, baselineFile, results);
console.error(`Running ${candidate.id}…`);
const candidateRun = await replay(manifest, candidateFile, results);
const inRange = n => n >= 220_000 && n <= 260_000;
const targetMet = [baseRun, candidateRun].every(run => inRange(run.usage?.firstPromptTokens));
const bothPassed = [baseRun, candidateRun].every(run => run.outcome === 'passed');
const compare = (base, candidate) => base != null && candidate != null ? candidate - base : null;
let baseCost = 0;
let candidateCost = 0;
const cumulativeCost = (total, cost) => total == null || cost == null ? null : total + cost;
const phases = (baseRun.phases ?? []).map((phase, index) => {
  const paired = candidateRun.phases?.[index];
  baseCost = cumulativeCost(baseCost, phase.usage?.estimatedCostUsd);
  candidateCost = cumulativeCost(candidateCost, paired?.usage?.estimatedCostUsd);
  return { prompt: phase.prompt, baseline: phase.usage, candidate: paired?.usage, cumulativeCandidateMinusBaselineUsd: compare(baseCost, candidateCost) };
});
const delta = compare(baseRun.usage?.estimatedCostUsd, candidateRun.usage?.estimatedCostUsd);
const edited = candidateRun.usage?.contextEdits;
const breakEven = !targetMet || !bothPassed || delta == null || edited == null ? 'inconclusive'
  : edited === 0 ? 'no context edit observed'
    : delta <= 0 ? 'candidate at or below baseline cost after three follow-ups' : 'not yet recouped';
const summarize = run => ({ profile: run.profile, outcome: run.outcome, usage: run.usage, report: join(run.artifactDir, 'result.json') });
console.log(JSON.stringify({ seed, targetMet, bothPassed, baseline: summarize(baseRun), candidate: summarize(candidateRun), phases, cumulativeCandidateMinusBaselineUsd: delta, breakEven }, null, 2));
process.exitCode = bothPassed && targetMet ? 0 : 1;
