const { beforeEach, test } = require("node:test");
const { HistoryDriver } = require("./support/history-driver.cjs");
const { ComparisonDriver } = require("./support/comparison-driver.cjs");
const assert = require("node:assert/strict");
const { readFile, rm, writeFile } = require("node:fs/promises");
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');

let history;
beforeEach(async t => { history = await HistoryDriver.start(t); });

test("lists saved attempts newest first without exposing private report fields", async () => {
  await history.savePassedAttempt();
  await history.saveFailedAttempt();

  await history.shouldListOnlyPublicMetrics();
});

test("shows prompt totals but keeps the post-first diagnostic out of the dashboard", async () => {
  await history.savePromptMetricAttempts();

  await history.shouldListKnownPromptTotals();
});

test("ignores incomplete attempts and reports unreadable records", async () => {
  await history.saveIncompleteAttempt();
  await history.saveUnreadableAttempt();
  await history.linkExternalAttempt();

  await history.shouldReportOneSkippedRecord();
});

test("serves the dashboard but does not expose logs or allow launches", async () => {
  await history.savePassedAttempt();

  await history.shouldOnlyServeDashboardAndReadOnlyHistory();
});

test("allows only the configured loopback Pi Chat origin to frame the dashboard", async () => {
  assert.equal(await history.frameAncestors(), "'none'");

  await history.restart({ host: "127.0.0.1", port: "8788" });
  assert.equal(await history.frameAncestors(), "http://127.0.0.1:8788");
  await history.shouldRejectWritesFrom("http://127.0.0.1:8788");

  await history.restart({ host: "example.test", port: "8788" });
  assert.equal(await history.frameAncestors(), "'none'");
  await history.restart({ host: "localhost", port: "8788; default-src *" });
  assert.equal(await history.frameAncestors(), "'none'");
});

test('runs reviewed saved inputs and repeats the resolved comparison', async () => {
  const bench = await ComparisonDriver.prepare(history);
  const { id } = await bench.launch();
  const finished = await bench.waitFor(id, 'complete');
  assert.deepEqual(finished.attempts.map(({ role, outcome }) => [role, outcome]), [['baseline', 'passed'], ['candidate', 'task_failed']]);
  assert.equal((await history.getHistory()).runs.length, 2);
  assert.equal((await bench.snapshot(id)).snapshot.scenario.config.start.length, 40);
  await history.restart();
  assert.equal((await bench.request('/comparisons')).data[0].id, id);
  await history.shouldShowOnlyProfileIds(finished.attempts);
  const rerun = await bench.request(`/comparisons/${id}/rerun`, {});
  assert.equal(rerun.status, 201);
  await bench.waitFor(rerun.data.id, 'complete');
  assert.deepEqual((await bench.snapshot(rerun.data.id)).snapshot, (await bench.snapshot(id)).snapshot);

  const reviewed = await bench.selection();
  await writeFile(bench.prompt, 'A different task now');
  const drift = await bench.request(`/comparisons/${id}/rerun`, {});
  assert.equal(drift.status, 409);
  assert.equal(drift.data.changes[0].role, 'scenario');
  assert.equal((await bench.request('/comparisons', reviewed)).status, 409);
  assert.equal((await history.getHistory()).runs.length, 4);
});

test('CLI and dashboard use the same reusable profile settings and scenario checks', async () => {
  const bench = await ComparisonDriver.prepare(history);
  const { id } = await bench.launch();
  const finished = await bench.waitFor(id, 'complete');
  const run = spawnSync(process.execPath, [join(__dirname, '../../cli.ts'), bench.scenarioFile, bench.candidateFile, join(history.dir, 'cli')], { encoding: 'utf8' });
  assert.equal(run.status, 1, run.stderr);
  const cli = JSON.parse(run.stdout);
  assert.equal(finished.attempts.find(attempt => attempt.role === 'candidate').outcome, 'task_failed');
  assert.equal(cli.outcome, 'checks_failed');
  assert.deepEqual(cli.checks.map(({ id, outcome }) => [id, outcome]), [['dispatch-contract', 'failed']]);
  const { data } = await bench.request('/comparison-catalog');
  assert.doesNotMatch(JSON.stringify(data), /REPLAY_FIXTURE_MODE/);
});

test('runs a saved suite in balanced pairs and does not score a broken grader', async () => {
  const bench = await ComparisonDriver.prepare(history);
  const suite = join(history.dir, 'suite.json');
  await writeFile(suite, JSON.stringify({ catalog: bench.catalogFile, scenarios: ['dispatch', 'dispatch-broken'],
    baseline: 'baseline', candidate: 'candidate', perProfile: 2 }));
  const run = (...args) => spawnSync(process.execPath, [join(__dirname, '../../cli.ts'), 'suite', suite, history.results, ...args],
    { encoding: 'utf8', timeout: 15_000 });
  const plan = run('--plan');
  assert.equal(plan.status, 0, plan.stderr);
  assert.equal(JSON.parse(plan.stdout).attempts, 8);
  assert.equal((await history.getHistory()).runs.length, 0);
  const result = run();
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.qualityDeltaPoints, null);
  assert.equal(report.rows[0].qualityDeltaPoints, -100);
  assert.equal(report.rows[1].qualityDeltaPoints, null);
  assert.deepEqual(report.rows.map(row => row.attempts.map(({ role }) => role)), [
    ['baseline', 'candidate', 'candidate', 'baseline'], ['candidate', 'baseline', 'baseline', 'candidate'],
  ]);
  assert.equal((await history.getHistory()).runs.length, 8);
  assert.deepEqual((await bench.request('/suites')).data.map(run => run.id), [report.id]);
});

async function savedSuite(history, bench, scenarios = ['dispatch', 'dispatch-broken']) {
  const file = join(history.results, 'replay-pilot-suite.json');
  await writeFile(file, JSON.stringify({ catalog: '.replay-comparison-catalog.json', scenarios,
    baseline: 'baseline', candidate: 'candidate', perProfile: 1 }));
  const { status, data } = await bench.request('/suite-plan');
  assert.equal(status, 200);
  return data.plan;
}

async function waitForSuite(bench, id, status) {
  for (let i = 0; i < 160; i++) {
    const response = await bench.request(`/suites/${id}`);
    assert.equal(response.status, 200);
    if (response.data.status === status) return response.data;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.fail(`Suite did not reach ${status}`);
}

test('loads one local suite, pins the plan, and reopens only suite results after restart', async () => {
  const bench = await ComparisonDriver.prepare(history);
  assert.deepEqual(await bench.request('/suite-plan'), { status: 200, data: { plan: null } });
  const plan = await savedSuite(history, bench);
  assert.deepEqual(plan.scenarios.map(scenario => scenario.id), ['dispatch', 'dispatch-broken']);
  assert.equal(plan.schedule.length, 4);
  assert.doesNotMatch(JSON.stringify(plan), /agent\.cjs|REPLAY_FIXTURE_MODE|repository|runner/);
  assert.deepEqual((await bench.request('/suites')).data, []);
  const diagnostic = await bench.launch();
  await bench.waitFor(diagnostic.id, 'complete');
  assert.deepEqual((await bench.request('/suites')).data, []);
  await writeFile(bench.prompt, 'Edited after plan review');
  assert.equal((await bench.request('/suites', { revision: plan.revision })).status, 409);
  const refreshed = (await bench.request('/suite-plan')).data.plan;
  assert.equal((await bench.request('/suites', { revision: refreshed.revision, file: bench.scenarioFile })).status, 400);
  const foreign = await fetch(new URL('/api/suites', history.url), { method: 'POST', headers: {
    Origin: 'https://other.invalid', 'Content-Type': 'application/json',
  }, body: JSON.stringify({ revision: refreshed.revision }) });
  assert.equal(foreign.status, 403);
  const launch = await bench.request('/suites', { revision: refreshed.revision });
  assert.equal(launch.status, 201);
  const report = await waitForSuite(bench, launch.data.id, 'complete');
  assert.equal(report.qualityDeltaPoints, null);
  assert.equal(report.rows[0].qualityDeltaPoints, -100);
  assert.ok(report.rows[1].attempts.flatMap(attempt => attempt.checks).some(check => check.outcome === 'error'));
  assert.doesNotMatch(JSON.stringify(report), /artifactDir|REPLAY_FIXTURE_MODE|repository|agent\.cjs/);
  await history.restart();
  assert.deepEqual((await bench.request(`/suites/${report.id}`)).data, report);
  assert.deepEqual((await bench.request('/suites')).data.map(run => run.id), [report.id]);
});

test('compares matching suite runs across candidate revisions and measures prompt tokens from saved attempts', async () => {
  const bench = await ComparisonDriver.prepare(history, { usage: true });
  async function run() {
    const plan = await savedSuite(history, bench, ['dispatch']);
    const launch = await bench.request('/suites', { revision: plan.revision });
    assert.equal(launch.status, 201);
    return waitForSuite(bench, launch.data.id, 'complete');
  }
  const first = await run();
  assert.match(first.comparisonKey, /^[a-f0-9]{64}$/);
  assert.deepEqual(first.rows[0].promptTokens, { baseline: { median: 35, samples: 1 }, candidate: { median: 35, samples: 1 } });
  const catalog = JSON.parse(await readFile(bench.catalogFile, 'utf8'));
  catalog.profiles[1].settings.Policy = 'new pruning settings';
  await writeFile(bench.catalogFile, JSON.stringify(catalog));
  const second = await run();
  assert.notEqual(second.candidate.revision, first.candidate.revision);
  assert.equal(second.comparisonKey, first.comparisonKey);
  catalog.scenarios[0].condition = 'Different cache condition';
  await writeFile(bench.catalogFile, JSON.stringify(catalog));
  const changedScenario = await run();
  assert.notEqual(changedScenario.comparisonKey, first.comparisonKey);
  catalog.profiles[1].settings.Model = 'Different model';
  await writeFile(bench.catalogFile, JSON.stringify(catalog));
  assert.equal((await run()).comparisonKey, null);
  assert.deepEqual((await bench.request('/suites')).data.slice(-2).map(item => item.comparisonKey), [first.comparisonKey, first.comparisonKey]);
  assert.doesNotMatch(JSON.stringify(first), /REPLAY_FIXTURE_MODE|artifactDir|agent\.cjs/);
  const oldAttempt = first.rows[0].attempts.find(attempt => attempt.role === 'baseline');
  await rm(join(history.results, oldAttempt.runId, 'result.json'));
  const partial = (await bench.request(`/suites/${first.id}`)).data;
  assert.deepEqual(partial.rows[0].promptTokens.baseline, { median: null, samples: 0 });
  assert.equal(partial.qualityDeltaPoints, first.qualityDeltaPoints);
});

test('normalizes overall speed and tokens by scenario and leaves incomplete scores unavailable', async () => {
  const { suiteOverall, scenarioMetric } = await import('../../history/domain/suite-comparison.ts');
  const report = {
    comparisonKey: 'same', status: 'complete', perProfile: 3,
    scenarios: [{ id: 'short' }, { id: 'medium' }, { id: 'long' }],
    rows: [
      ['short', 3, 10, 5, 100, 25], ['medium', 2, 20, 20, 200, null], ['long', 3, 1000, 900, 2000, 1500],
    ].map(([id, passed, a, b, tokensA, tokensB]) => ({ id,
      profiles: [{ role: 'baseline', passed: 3, scored: 3, medianAgentMs: a, wallSamples: 3 },
        { role: 'candidate', passed, scored: 3, medianAgentMs: b, wallSamples: 3 }],
      promptTokens: { baseline: { median: tokensA, samples: 3 }, candidate: { median: tokensB, samples: tokensB === null ? 0 : 3 } },
    })),
  };
  const ref = { run: report, role: 'baseline' };
  const candidate = { run: report, role: 'candidate' };
  assert.equal(Math.round(suiteOverall(candidate, ref, 'pass') * 10) / 10, 88.9);
  assert.equal(Math.round(suiteOverall(candidate, ref, 'time')), -10);
  assert.equal(suiteOverall(candidate, ref, 'tokens'), null);
  assert.equal(scenarioMetric(candidate, 'short', 'tokens').value, 25);
  assert.equal(suiteOverall(candidate, { ...ref, run: { ...report, comparisonKey: 'different' } }, 'time'), null);
  report.rows[0].profiles[1].scored = 2;
  assert.equal(suiteOverall(candidate, ref, 'pass'), null);
});

test('run scenario and run suite cannot overlap; cancelling keeps the saved suite and skips queued work', async () => {
  const bench = await ComparisonDriver.prepare(history, { wait: true });
  const plan = await savedSuite(history, bench, ['dispatch']);
  const selection = await bench.selection();
  const scenario = await bench.launch();
  assert.equal((await bench.request('/suites', { revision: plan.revision })).status, 409);
  await bench.request(`/comparisons/${scenario.id}/cancel`, {});
  await bench.waitFor(scenario.id, 'cancelled');
  await rm(bench.started, { force: true });
  const launch = await bench.request('/suites', { revision: plan.revision });
  assert.equal(launch.status, 201);
  const id = launch.data.id;
  await bench.waitForAgent();
  assert.equal((await bench.request('/comparisons', selection)).status, 409);
  assert.equal((await bench.request('/suites', { revision: plan.revision })).status, 409);
  assert.equal((await bench.request(`/suites/${id}/cancel`, {})).status, 200);
  const report = await waitForSuite(bench, id, 'cancelled');
  assert.equal(report.qualityDeltaPoints, null);
  assert.deepEqual(report.rows.flatMap(row => row.attempts).map(attempt => [attempt.role, attempt.outcome]), [['baseline', 'cancelled']]);
  assert.deepEqual((await bench.request('/suites')).data.map(run => run.id), [id]);
});

test('separates runner and grader errors from failed tasks in a repeated comparison', async () => {
  const bench = await ComparisonDriver.prepare(history);
  const { id } = await bench.launch({ scenario: 'dispatch-broken', candidate: 'broken', perProfile: 2 });
  const finished = await bench.waitFor(id, 'complete');
  assert.deepEqual(finished.attempts.map(({ outcome }) => outcome), ['grader_error', 'runner_error', 'grader_error', 'runner_error']);
  assert.equal((await history.getHistory()).runs.filter(run => run.outcome === 'grader_error').length, 2);
});

test('rejects arbitrary launch input and foreign origins, and cancels without starting queued attempts', async () => {
  const bench = await ComparisonDriver.prepare(history, { wait: true });
  const payload = await bench.selection({ perProfile: 3 });
  assert.equal((await bench.request('/comparisons', { ...payload, command: ['sh'] })).status, 400);
  const foreign = await fetch(new URL('/api/comparisons', history.url), { method: 'POST', headers: { Origin: 'https://other.invalid', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  assert.equal(foreign.status, 403);
  const { id } = await bench.launch({ perProfile: 3 });
  const running = await bench.waitFor(id, 'running');
  assert.equal(running.active.role, 'baseline');
  await bench.waitForAgent();
  assert.equal((await bench.request('/comparisons', payload)).status, 409);
  assert.equal((await bench.request(`/comparisons/${id}/cancel`, {})).status, 200);
  const cancelled = await bench.waitFor(id, 'cancelled');
  assert.deepEqual(cancelled.attempts.map(({ outcome }) => outcome), ['cancelled']);
  assert.deepEqual((await history.getHistory()).runs.map(run => run.outcome), ['cancelled']);
});
