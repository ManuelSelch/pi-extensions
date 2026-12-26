import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profileSchema, scenarioSchema } from '../../domain/config.ts';

const [saved, output, ...extra] = process.argv.slice(2);
if (!saved || extra.length) {
  console.error('Usage: node replay-benchmark/scenarios/dispatch-long-context/save-dashboard.mjs <prepared-codex-policy-experiment> [catalog.json]');
  process.exit(2);
}
const experiment = realpathSync(saved);
const results = dirname(experiment);
const catalogFile = output ? resolve(output) : join(results, '.replay-comparison-catalog.json');
const catalogDir = dirname(catalogFile);
const read = file => JSON.parse(readFileSync(join(experiment, file), 'utf8'));
const roleNames = { baseline: 'Baseline', candidate: 'Codex pruning', observe: 'Codex observe' };
const policies = { baseline: 'No pruning', candidate: 'Prune eligible history', observe: 'Observe only' };
const argv = Object.fromEntries(Object.keys(roleNames).map(id => {
  const profile = profileSchema.parse(read(`${id}.json`));
  if (profile.id !== id) throw new Error('Expected the saved Dispatch baseline, candidate and observe profiles.');
  if (profile.env?.PI_PALIMPSEST_EXPERIMENT !== id) throw new Error('Prepare a fresh Dispatch experiment to save its profile settings.');
  return [id, profile.command];
}));
const extension = join(experiment, 'palimpsest', 'src', 'index.ts');
for (const id of ['candidate', 'observe']) {
  const expected = [...argv.baseline, '-e', extension];
  if (JSON.stringify(argv[id]) !== JSON.stringify(expected)) throw new Error(`Unexpected saved Dispatch command for ${id}.`);
}
const setting = flag => {
  const i = argv.baseline.indexOf(flag);
  const value = i < 0 ? undefined : argv.baseline[i + 1];
  if (!value || !/^[\w.:-]{1,60}$/.test(value)) throw new Error(`Save an explicit Dispatch ${flag} setting first.`);
  return value;
};
const shared = { Provider: setting('--provider'), Model: setting('--model'), Thinking: setting('--thinking') };
const profiles = Object.keys(roleNames).map(id => ({
  file: relative(catalogDir, join(experiment, `${id}.json`)), name: roleNames[id],
  settings: { ...shared, Extension: id === 'baseline' ? 'Off' : 'Palimpsest', 'Context policy': policies[id] },
  dependencies: id === 'baseline' ? [] : ['palimpsest/src', 'palimpsest/package.json'],
}));
mkdirSync(results, { recursive: true, mode: 0o700 });
const configs = mkdtempSync(join(results, '.dispatch-dashboard-'));
const check = fileURLToPath(new URL('./dashboard-check.mjs', import.meta.url));
const assertions = fileURLToPath(new URL('./check.mjs', import.meta.url));
try {
  const scenarios = ['cold', 'warm'].map(condition => {
    const source = scenarioSchema.parse(read(`${condition}.json`));
    if (source.id !== `dispatch-codex-${condition}-v1` || !source.seedSession || source.checks.length !== 1 || source.checks[0].id !== 'dispatch-contract') {
      throw new Error(`Unexpected Dispatch ${condition} fixture.`);
    }
    const file = join(configs, `${condition}.json`);
    const absolute = path => resolve(experiment, path);
    writeFileSync(file, JSON.stringify({
      ...source, repository: absolute(source.repository), seedSession: absolute(source.seedSession),
      prompt: absolute(source.prompt), followUps: source.followUps?.map(absolute),
      checks: [{ ...source.checks[0], command: [process.execPath, check], failureExitCode: 10 }],
    }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    const cold = condition === 'cold';
    return {
      file: relative(catalogDir, file), dependencies: [assertions],
      name: cold ? 'Dispatch' : 'Dispatch (warm cache)', condition: cold ? 'Cold cache' : 'Warm cache',
      use: cold ? 'Compare profiles on a long, noisy session without a cache warmup.' : 'Compare profiles on the same long session after a cache warmup.',
      checks: 'Whether the agent keeps earlier rules for labels, lanes and receipts. Records time and token use.',
      limits: cold ? 'Doesn’t measure warm-cache behavior or general coding ability.' : 'Doesn’t measure cold-cache behavior or guarantee the same cache hits next time.',
    };
  });
  writeFileSync(catalogFile, JSON.stringify({ scenarios, profiles }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  console.log(`Saved Dispatch scenarios and profiles from ${basename(experiment)}. No attempts started.`);
} catch (error) {
  rmSync(configs, { recursive: true, force: true });
  throw error;
}
