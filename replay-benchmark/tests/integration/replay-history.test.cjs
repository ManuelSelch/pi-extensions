const { beforeEach, test } = require("node:test");
const { HistoryDriver } = require("./support/history-driver.cjs");
const { ComparisonDriver } = require("./support/comparison-driver.cjs");
const assert = require("node:assert/strict");
const { writeFile } = require("node:fs/promises");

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
  await history.shouldShowSavedProfileNames(finished.attempts);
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
