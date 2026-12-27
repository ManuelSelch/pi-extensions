const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFile, mkdir, writeFile } = require('node:fs/promises');
const { execFileSync } = require('node:child_process');
const { fixture, config, waitFor } = require('../pipeline-helpers.cjs');

test('Pi discovers the pipeline directory entry point', async t => {
  const f = await fixture(t);
  const { discoverAndLoadExtensions } = await import('../../../node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/loader.js');

  const result = await discoverAndLoadExtensions([path.resolve(__dirname, '../..')], f.root, path.join(f.root, 'empty-agent'));

  assert.deepEqual(result.errors, []);
  assert.equal(result.extensions.length, 1);
  assert.ok(result.extensions[0].tools.has('pipeline_status'));
});

test('slash command runs all jobs of the selected suite only', async t => {
  const f = await fixture(t);
  const before = process.env.PI_CODING_AGENT_DIR; process.env.PI_CODING_AGENT_DIR = f.cache;
  t.after(() => { if (before === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = before; });
  const { loadExtensions } = await import('../../../node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/loader.js');
  const result = await loadExtensions([path.resolve(__dirname, '../..', 'index.ts')], f.root);
  assert.deepEqual(result.errors, []);
  const ext = result.extensions[0], notices = [];
  const ctx = { cwd: f.root, hasUI: true, ui: { confirm: async () => true, notify: text => notices.push(text) } };
  const command = [process.execPath, '-e', 'console.log("ok")'];
  await ext.tools.get('pipeline_configure').definition.execute('config', { config: { suites: {
    web: { jobs: { lint: { command }, test: { command } } },
    server: { jobs: { test: { command } } },
  } } }, undefined, undefined, ctx);

  await ext.commands.get('pipeline').handler('run web', ctx);
  await waitFor(() => notices.some(text => text.includes('web/test: passed')));

  const status = await ext.tools.get('pipeline_status').definition.execute('status', {}, undefined, undefined, ctx);
  assert.equal(status.details.suites.web.jobs.lint.outcome, 'passed');
  assert.equal(status.details.suites.web.jobs.test.outcome, 'passed');
  assert.equal(status.details.suites.server.jobs.test.outcome, 'never');
});

test('Pi run tool and slash command report affected checks separately from an empty selection', async t => {
  const f = await fixture(t);
  const before = process.env.PI_CODING_AGENT_DIR; process.env.PI_CODING_AGENT_DIR = f.cache;
  t.after(() => { if (before === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = before; });
  const git = (...args) => execFileSync('git', args, { cwd: f.root });
  git('init', '-q');
  const { loadExtensions } = await import('../../../node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/loader.js');
  const { extensions: [ext], errors } = await loadExtensions([path.resolve(__dirname, '../..', 'index.ts')], f.root);
  assert.deepEqual(errors, []);
  const notices = [];
  const ctx = { cwd: f.root, hasUI: true, ui: { confirm: async () => true, notify: text => notices.push(text) } };
  const invoke = (tool, args) => ext.tools.get(tool).definition.execute(tool, args, undefined, undefined, ctx);
  const command = [process.execPath, '-e', 'console.log("ok")'];
  await invoke('pipeline_configure', { config: { suites: { web: { command, paths: ['web'] }, api: { command, paths: ['api'] } } } });
  git('add', '.pi/pipeline.yaml');
  git('-c', 'user.name=Pipeline Test', '-c', 'user.email=pipeline@example.test', 'commit', '-qm', 'configure');

  await ext.commands.get('pipeline').handler('run --affected HEAD', ctx);
  await waitFor(() => notices.some(text => text === 'No affected suites; no checks ran.'));
  const empty = await invoke('pipeline_run', { affectedBase: 'HEAD' });
  assert.equal(empty.isError, false);
  assert.equal(empty.details.results.length, 0);
  assert.match(empty.content[0].text, /No affected suites; no checks ran/);

  await mkdir(path.join(f.root, 'api'));
  await writeFile(path.join(f.root, 'api', 'change'), 'new');
  const selected = await invoke('pipeline_run', { affectedBase: 'HEAD' });
  assert.equal(selected.details.affectedBase, 'HEAD');
  assert.deepEqual(selected.details.results.map(result => result.suite), ['api']);
});

test('pipeline shows failure evidence and every log path without returning successful command output', async t => {
  const f = await fixture(t);
  const before = process.env.PI_CODING_AGENT_DIR; process.env.PI_CODING_AGENT_DIR = f.cache;
  t.after(() => { if (before === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = before; });
  const { loadExtensions } = await import('../../../node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/loader.js');
  const loaded = await loadExtensions([path.resolve(__dirname, '../..', 'index.ts')], f.root);
  const ctx = { cwd: f.root, hasUI: true, ui: { confirm: async () => true } };
  const invoke = (tool, args) => loaded.extensions[0].tools.get(tool).definition.execute(tool, args, undefined, undefined, ctx);
  const command = script => ({ command: [process.execPath, '-e', script] });
  await invoke('pipeline_configure', { config: { suites: { unit: { jobs: {
    first: command(`console.log('SUCCESS-NOISE-'.repeat(1600))`),
    second: command(`console.log('FAILURE-NOISE-'.repeat(2000)); console.error('AssertionError: expected 6, received 5'); process.exitCode = 3`),
  } } } } });

  const run = await invoke('pipeline_run', { suite: 'unit' });
  const status = await invoke('pipeline_status', {});

  assert.equal(run.isError, true);
  const result = run.content[0].text;
  assert.ok(result.length < 3500);
  assert.match(result, /unit\/first: passed/);
  assert.match(result, /unit\/second: failed .*exit 3/);
  assert.match(result, /AssertionError: expected 6, received 5/);
  assert.doesNotMatch(result, /SUCCESS-NOISE/);
  const unitStatus = JSON.parse(status.content[0].text).suites.unit;
  assert.ok([unitStatus, ...Object.values(unitStatus.jobs)].every(step => !Object.hasOwn(step, 'output')));
  assert.ok(run.details.every(step => !Object.hasOwn(step, 'output')));
  for (const step of run.details) {
    assert.ok(result.includes(step.logPath));
    assert.match(await readFile(step.logPath, 'utf8'), /NOISE/);
  }
});

test('real Pi loader integrates config approval, hidden/populated widgets and silent after-agent execution', async t => {
  const f = await fixture(t);
  const before = process.env.PI_CODING_AGENT_DIR; process.env.PI_CODING_AGENT_DIR = f.cache;
  t.after(() => { if (before === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = before; });
  const { loadExtensions } = await import('../../../node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/loader.js');
  const result = await loadExtensions([path.resolve(__dirname, '../..', 'index.ts')], f.root);
  assert.deepEqual(result.errors, []); assert.equal(result.extensions.length, 1);
  const ext = result.extensions[0], widgets = [];
  assert.deepEqual([...ext.tools.keys()].sort(), ['pipeline_configure', 'pipeline_run', 'pipeline_status', 'pipeline_wait']);
  assert.ok(ext.commands.has('pipeline'));
  let confirmations = 0, notifications = 0;
  const reviews = [];
  const schema = ext.tools.get('pipeline_configure').definition.parameters.properties.config;
  assert.equal(schema.properties.version, undefined);
  assert.equal(schema.additionalProperties, false);
  const ctx = { cwd: f.root, mode: 'rpc', hasUI: true, isIdle: () => true, ui: {
    theme: { fg: (_color, text) => text }, setWidget: (_key, content) => widgets.push(content),
    confirm: async (_title, text) => { confirmations++; reviews.push(text); return true; }, notify: () => { notifications++; },
  } };
  async function event(name) { for (const handler of ext.handlers.get(name) ?? []) await handler({ type: name }, ctx); }
  t.after(() => event('session_shutdown'));
  await event('session_start'); assert.equal(widgets.at(-1), undefined);
  const c = config('console.log("actual Pi loader auto passed")'); c.suites.unit.auto = 'after-agent';
  c.prepare = { command: [process.execPath, '-e', 'console.log("actual Pi loader preparation passed")'] };
  const saved = await ext.tools.get('pipeline_configure').definition.execute('config', { config: c }, undefined, undefined, ctx);
  assert.equal(saved.details.saved, true);
  assert.equal(saved.details.configPath, f.configPath);
  assert.match(reviews[0], /prepare\s+.*timeout 300s/s);
  assert.doesNotMatch(reviews[0], /suites:|Suites with|Configuration \(/);
  c.suites.unit.timeoutSeconds = 120;
  await ext.tools.get('pipeline_configure').definition.execute('update', { config: c }, undefined, undefined, ctx);
  assert.match(reviews[1], /\n\nunit\n/);
  assert.match(reviews[1], /- timeout: 300s\n\+ timeout: 120s/);
  assert.doesNotMatch(reviews[1], /command:|Before:|After:/);
  await event('agent_start'); await event('agent_settled');
  await waitFor(() => widgets.some(lines => /✓ Local +1\/1/.test(lines?.join('\n') ?? '')));
  const status = await ext.tools.get('pipeline_status').definition.execute('status', {}, undefined, undefined, ctx);
  assert.equal(status.details.suites.unit.outcome, 'passed'); assert.equal(Object.hasOwn(status.details.suites.unit, 'stale'), false);
  assert.equal(status.details.prepare.outcome, 'passed');
  assert.ok(widgets.every(lines => !lines?.join('\n').includes('✓ prepare')), 'successful preparation stays hidden');
  const rerun = await ext.tools.get('pipeline_run').definition.execute('run', { suite: 'unit' }, undefined, undefined, ctx);
  assert.equal(rerun.isError, false);
  assert.deepEqual(rerun.details.map(result => result.suite), ['unit']);
  assert.equal(confirmations, 2); assert.equal(notifications, 0);
  await event('session_shutdown'); assert.equal(widgets.at(-1), undefined);
});
