const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const cli = path.resolve(__dirname, '../../cli.ts');

function fixture(t, agent, timeoutSeconds = 5, withFollowUp = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-replay-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (file, content) => fs.writeFileSync(path.join(root, file), content);
  const git = (...args) => execFileSync('git', ['-C', path.join(root, 'repo'), ...args], { encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(root, 'repo'));
  git('init', '-q');
  put('repo/value.txt', 'broken\n');
  git('add', '.');
  git('-c', 'user.name=Replay', '-c', 'user.email=replay@example.test', 'commit', '-qm', 'Start');
  const start = git('rev-parse', 'HEAD');
  put('repo/value.txt', 'dirty source\n');
  put('prompt.md', 'Fix the value\n');
  if (withFollowUp) put('follow-up.md', 'Check the value again\n');
  put('agent.cjs', agent);
  put('check.cjs', `
    const fs = require('node:fs');
    const cp = require('node:child_process');
    if (fs.existsSync('.git/scratch') || cp.execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim() !== '${start}') process.exit(2);
    if (fs.readFileSync('value.txt', 'utf8') !== 'fixed\\n' || !fs.existsSync('added.txt')) process.exit(1);
  `);
  put('scenario.json', JSON.stringify({
    id: 'fix-value', repository: './repo', start, prompt: 'prompt.md', timeoutSeconds,
    ...(withFollowUp ? { followUps: ['follow-up.md'] } : {}),
    checks: [{ id: 'value', command: [process.execPath, '{fixtureDir}/check.cjs'], timeoutSeconds: 5 }],
  }));
  put('profile.json', JSON.stringify({ id: 'baseline', command: [process.execPath, path.join(root, 'agent.cjs')] }));
  return {
    root, start,
    run: () => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', cli, 'scenario.json', 'profile.json', 'results'], {
      cwd: root, encoding: 'utf8', timeout: 15_000,
    }),
  };
}

const completion = `
  console.log(JSON.stringify({type: 'message_end', message: {role: 'assistant', stopReason: 'stop', usage: {input: 20, output: 4, cacheRead: 10, cacheWrite: 5, cost: {total: 0.02}}}}));
  console.log(JSON.stringify({type: 'agent_settled', aborted: false}));
`;

function report(run, exit) {
  assert.equal(run.status, exit, run.stderr || run.error?.message);
  return JSON.parse(run.stdout);
}

test('grades the submitted patch from the pinned commit without touching the source checkout', t => {
  const task = fixture(t, `
    const fs = require('node:fs');
    if (process.argv[2] !== '--mode' || process.argv[3] !== 'json' || process.argv.at(-1) !== 'Fix the value\\n') process.exit(4);
    if (fs.readFileSync('value.txt', 'utf8') !== 'broken\\n') process.exit(5);
    fs.writeFileSync('value.txt', 'fixed\\n');
    fs.writeFileSync('added.txt', 'new file');
    fs.mkdirSync('.git/scratch');
    const path = require('node:path');
    const sessionDir = path.join(process.argv[process.argv.indexOf('--session-dir') + 1], 'test-project');
    fs.mkdirSync(sessionDir, { recursive: true });
    const entries = [{type: 'session'}, {type: 'context_edit'}, {type: 'message'}, {type: 'context_edit'}];
    fs.writeFileSync(path.join(sessionDir, 'session.jsonl'), entries.map(entry => JSON.stringify(entry)).join('\\n') + '\\n');
    ${completion}
  `);

  const result = report(task.run(), 0);

  assert.equal(result.outcome, 'passed');
  assert.equal(result.start, task.start);
  assert.equal(result.checks[0].outcome, 'passed');
  assert.equal(result.usage.estimatedCostUsd, 0.02);
  assert.equal(result.usage.peakPromptTokens, 35);
  assert.equal(result.usage.contextEdits, 2);
  assert.match(fs.readFileSync(path.join(result.artifactDir, 'submission.patch'), 'utf8'), /added\.txt/);
  assert.ok(fs.existsSync(path.join(result.artifactDir, 'result.json')));
  assert.ok(fs.existsSync(path.join(result.artifactDir, 'events.jsonl')));
  assert.equal(fs.readFileSync(path.join(task.root, 'repo/value.txt'), 'utf8'), 'dirty source\n');
});

test('grade-only uses the normal checker without launching an agent', t => {
  const task = fixture(t, `throw new Error('must not launch an agent');`);
  const scenarioFile = path.join(task.root, 'scenario.json');
  const scenario = JSON.parse(fs.readFileSync(scenarioFile, 'utf8'));
  scenario.checks[0].failureExitCode = 1;
  scenario.repository = { env: 'REPLAY_TEST_REPOSITORY' };
  fs.writeFileSync(scenarioFile, JSON.stringify(scenario));
  const gradeFrom = (repository, ...args) => spawnSync(process.execPath, [cli, 'grade', 'scenario.json', 'results', ...args], {
    cwd: task.root, encoding: 'utf8', timeout: 15_000,
    env: { ...process.env, REPLAY_TEST_REPOSITORY: repository },
  });
  const missing = gradeFrom('');
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /Set REPLAY_TEST_REPOSITORY/);
  const grade = (...args) => gradeFrom(path.join(task.root, 'repo'), ...args);
  const broken = report(grade(), 1);
  assert.equal(broken.outcome, 'checks_failed');
  assert.equal(broken.checks[0].outcome, 'failed');
  assert.ok(!fs.existsSync(path.join(broken.artifactDir, 'events.jsonl')));
  fs.writeFileSync(path.join(task.root, 'good.patch'), [
    'diff --git a/value.txt b/value.txt', '--- a/value.txt', '+++ b/value.txt', '@@ -1 +1 @@', '-broken', '+fixed',
    'diff --git a/added.txt b/added.txt', 'new file mode 100644', '--- /dev/null', '+++ b/added.txt', '@@ -0,0 +1 @@', '+new', '',
  ].join('\n'));
  assert.equal(report(grade('good.patch'), 0).outcome, 'passed');
  assert.equal(fs.readFileSync(path.join(task.root, 'repo/value.txt'), 'utf8'), 'dirty source\n');
  fs.writeFileSync(path.join(task.root, 'check.cjs'), 'process.exit(3);');
  assert.equal(report(grade(), 1).outcome, 'grader_error');
});

test('an agent that claims success still fails an independent checker', t => {
  const task = fixture(t, completion);

  const result = report(task.run(), 1);

  assert.equal(result.outcome, 'checks_failed');
  assert.equal(result.checks[0].exitCode, 1);
});

test('a timed-out run is saved and not graded', t => {
  const task = fixture(t, 'setInterval(() => {}, 100);', 0.2);

  const result = report(task.run(), 1);

  assert.equal(result.outcome, 'agent_timeout');
  assert.equal(result.usage.estimatedCostUsd, null);
  assert.deepEqual(result.checks, []);
});

test('runs the follow-up in the same process and reports usage and edits for each phase', t => {
  const task = fixture(t, `
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    assert.deepEqual(process.argv.slice(process.argv.indexOf('--') + 1), ['Fix the value\\n', 'Check the value again\\n']);
    ${completion}
    console.log(JSON.stringify({type: 'agent_start'}));
    console.log(JSON.stringify({type: 'entry_appended', entry: {type: 'context_edit'}}));
    fs.writeFileSync('value.txt', 'fixed\\n');
    fs.writeFileSync('added.txt', 'follow-up output');
    ${completion}
  `, 5, true);

  const result = report(task.run(), 0);

  assert.equal(result.outcome, 'passed');
  assert.equal(result.usage.input, 40);
  assert.deepEqual(result.phases.map(p => [p.prompt, p.usage.input, p.usage.contextEdits, p.status]), [
    ['prompt.md', 20, 0, 'completed'], ['follow-up.md', 20, 1, 'completed'],
  ]);
  assert.ok(result.phases.every(p => Number.isInteger(p.elapsedMs) && p.elapsedMs >= 0));
});

test('forks the frozen session and measures the first new request, not the later peak', t => {
  const task = fixture(t, `
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const seed = process.argv[process.argv.indexOf('--fork') + 1];
    assert.equal(fs.readFileSync(seed, 'utf8'), '{"type":"session"}\\n');
    fs.writeFileSync('value.txt', 'fixed\\n');
    fs.writeFileSync('added.txt', 'follow-up output');
    ${completion}
    console.log(JSON.stringify({type: 'compaction_end', result: { usage: {input: 100, output: 4, cacheRead: 0, cacheWrite: 5, cost: {total: 0.02}} }}));
    ${completion.replace('cacheRead: 10', 'cacheRead: 200')}
  `, 5, true);
  const seed = path.join(task.root, 'seed.jsonl');
  fs.writeFileSync(seed, '{"type":"session"}\n');
  const manifest = path.join(task.root, 'scenario.json');
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest)), seedSession: 'seed.jsonl' }));

  const result = report(task.run(), 0);

  assert.equal(result.usage.firstPromptTokens, 35);
  assert.equal(result.usage.peakPromptTokens, 225);
  assert.equal(result.usage.totalPromptTokens, 365);
  assert.equal(result.usage.averagePromptTokensAfterFirst, 225);
  assert.equal(result.phases[1].usage.firstPromptTokens, 225);
  assert.equal(result.phases[1].usage.totalPromptTokens, 330);
  assert.equal(result.phases[1].usage.averagePromptTokensAfterFirst, null);
  assert.equal(result.usage.turns, 2);
  assert.equal(fs.readFileSync(seed, 'utf8'), '{"type":"session"}\n');
});

test('does not report cumulative context as complete when a request lacks usage', t => {
  const task = fixture(t, `
    const fs = require('node:fs');
    fs.writeFileSync('value.txt', 'fixed\\n');
    fs.writeFileSync('added.txt', 'output');
    console.log(JSON.stringify({type: 'message_end', message: {role: 'assistant', stopReason: 'toolUse'}}));
    ${completion}
  `);

  const result = report(task.run(), 0);

  assert.equal(result.usage.peakPromptTokens, 35);
  assert.equal(result.usage.totalPromptTokens, null);
  assert.equal(result.usage.averagePromptTokensAfterFirst, null);
});

test('does not grade when the follow-up did not run', t => {
  const task = fixture(t, completion, 5, true);

  const result = report(task.run(), 1);

  assert.equal(result.outcome, 'agent_failed');
  assert.deepEqual(result.phases.map(p => p.status), ['completed', 'not_run']);
  assert.deepEqual(result.checks, []);
});

test('Codex policy rejects small rewrites and budgets for a complete cache miss', async () => {
  const { planCodexEdit, approveCodexEdit } = await import('../../scenarios/dispatch-long-context/codex-policy.mjs');
  const lines = new Map([
    ['decision', { id: 'decision', role: 'user', content: 'Keep this decision' }],
    ['small', { id: 'small', role: 'toolResult', content: 'a'.repeat(16_000) }],
    ['archive', { id: 'archive', role: 'toolResult', content: 'a'.repeat(800_000) }],
  ]);
  const rates = { input: 2, cacheRead: 0.1, cacheWrite: 2.5 };
  const plan = planCodexEdit(lines, rates, 250_000);

  assert.deepEqual(plan.targets.map(target => target.id), ['archive', 'small']);
  assert.equal(plan.inputRate, 2);
  assert.equal(plan.rebuildTokens, 45_998);
  assert.equal(plan.breakEven, 5);
  assert.equal(planCodexEdit(new Map([['small', lines.get('small')]]), rates, 250_000), undefined);

  const replace = targetId => ({ targetId, replacement: { content: '[result removed]' } });
  assert.equal(approveCodexEdit(plan, [replace('small')]), undefined);
  assert.equal(approveCodexEdit(plan, [replace('archive'), replace('decision')]), undefined);
  assert.equal(approveCodexEdit(plan, [replace('archive')]).savedTokens, 199_996);
});

test('cache probe detects a changed prefix without exposing request content', async () => {
  const { summarizePayload } = await import('../../scenarios/dispatch-long-context/cache-probe.mjs');
  const first = summarizePayload({ instructions: 'private instructions', input: [{ role: 'user', content: 'private context' }] });
  const appended = summarizePayload({ instructions: 'private instructions', input: [
    { role: 'user', content: 'private context' }, { type: 'function_call_output', output: 'private result' },
  ] }, first.state);
  const changed = summarizePayload({ instructions: 'new instructions', input: [{ role: 'user', content: 'changed context' }] }, appended.state);

  assert.equal(appended.trace.sharedPrefixItems, 1);
  assert.deepEqual(appended.trace.changedSettings, []);
  assert.equal(changed.trace.sharedPrefixItems, 0);
  assert.deepEqual(changed.trace.changedSettings, ['instructions']);
  assert.doesNotMatch(JSON.stringify(changed), /private|changed context|new instructions/);
});

test('explicit probe batch accepts only pinned, cost-effective tool results', async () => {
  const { approvedProbeBatch, pinToolResult } = await import('../../scenarios/dispatch-long-context/cache-probe.mjs');
  const entry = (id, role, content) => ({ id, type: 'message', message: { role, content } });
  const old = entry('old', 'toolResult', 'a'.repeat(800_000));
  const decision = entry('decision', 'user', 'a'.repeat(800_000));
  const projection = (...entries) => entries.map(sourceEntry => ({ sourceEntry, messages: [sourceEntry.message] }));
  const rates = { input: 2, cacheRead: 0.1 };
  const pins = [pinToolResult(old)];

  assert.equal(pinToolResult(decision), null);
  assert.deepEqual(approvedProbeBatch(projection(old), pins, rates, 230_000).map(draft => draft.targetId), ['old']);
  assert.deepEqual(approvedProbeBatch(projection({ ...old, message: { ...old.message, content: 'changed' } }), pins, rates, 230_000), []);
  assert.deepEqual(approvedProbeBatch(projection(decision), pins, rates, 230_000), []);
});

test('a zero exit without valid completion is not graded', t => {
  const task = fixture(t, `console.log('not a Pi event');`);

  const result = report(task.run(), 1);

  assert.equal(result.outcome, 'agent_failed');
  assert.deepEqual(result.checks, []);
});
