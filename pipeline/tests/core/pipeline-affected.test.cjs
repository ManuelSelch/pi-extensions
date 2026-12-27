const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { load, fixture, approve } = require('../pipeline-helpers.cjs');
const { Pipeline, validateConfig } = load();
const step = { command: [process.execPath, '-e', 'console.log("ran")'] };

async function repo(t, suites, prepare) {
  const { root, cache } = await fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const put = async (file, value = file) => {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), value);
  };
  git('init', '-q');
  git('config', 'user.name', 'Pipeline Test');
  git('config', 'user.email', 'pipeline@example.test');
  const pipeline = new Pipeline(root, cache);
  await pipeline.configure({ suites, ...(prepare ? { prepare } : {}) }, approve);
  for (const file of ['web/a', 'api/a', 'shared/a', 'docs/a']) await put(file);
  await put('.gitignore', 'ignored/\n');
  const commit = () => { git('add', '-A'); git('commit', '-qm', 'change'); return git('rev-parse', 'HEAD'); };
  return { pipeline, git, put, commit, base: commit() };
}

const names = results => Array.from(results, r => r.job ? `${r.suite}/${r.job}` : r.suite);

test('affected mode compares from the merge base and runs every job in an affected suite in order', async t => {
  const { pipeline, git, put, commit, base } = await repo(t, {
    web: { ...step, paths: ['web', 'shared'] },
    api: { paths: ['api', 'shared'], jobs: { unit: step, integration: step } },
    smoke: step,
  });
  git('checkout', '-qb', 'upstream');
  await put('web/upstream');
  commit();
  git('checkout', '-qb', 'candidate', base);
  await put('api/a', 'candidate change');
  commit();

  const results = await pipeline.run('all', { affectedBase: 'upstream' });

  assert.deepEqual(names(results), ['api/unit', 'api/integration', 'smoke']);
  assert.deepEqual(names(await pipeline.run()), ['web', 'api/unit', 'api/integration', 'smoke']);
  assert.deepEqual(names(await pipeline.run('web')), ['web']);
});

test('affected mode includes staged renames, unstaged deletions and nonignored untracked paths', async t => {
  const { pipeline, git, put } = await repo(t, {
    web: { ...step, paths: ['web'] },
    api: { ...step, paths: ['api/a'] },
    shared: { ...step, paths: ['shared'] },
    odd: { ...step, paths: ['odd folder'] },
    ignored: { ...step, paths: ['ignored'] },
    prefix: { ...step, paths: ['web-ext'] },
  });
  git('mv', 'web/a', 'shared/moved');
  await put('odd folder/untracked\nfile');
  await put('ignored/untracked');
  git('rm', 'api/a');
  git('reset', '-q', 'HEAD', '--', 'api/a');

  assert.deepEqual(names(await pipeline.run('all', { affectedBase: 'HEAD' })), ['web', 'api', 'shared', 'odd']);
});

test('no affected suites does not run preparation or replace previous results', async t => {
  const { pipeline, put } = await repo(t, { web: { ...step, paths: ['web'] } }, step);
  await put('web-extra/a');

  assert.deepEqual(names(await pipeline.run('all', { affectedBase: 'HEAD' })), []);
  const status = await pipeline.status();
  assert.equal(status.prepare.outcome, 'never');
  assert.equal(status.suites.web.outcome, 'never');
});

test('preparation can make another suite affected before suites start', async t => {
  const prepare = { command: [process.execPath, '-e', 'require("node:fs").writeFileSync("api/generated", "input")'] };
  const { pipeline, put } = await repo(t, { web: { ...step, paths: ['web'] }, api: { ...step, paths: ['api'] } }, prepare);
  await put('web/modified');

  assert.deepEqual(names(await pipeline.run('all', { affectedBase: 'HEAD' })), ['prepare', 'web', 'api']);
});

test('a passing suite cannot silently leave a newly affected suite unchecked', async t => {
  const web = { command: [process.execPath, '-e', 'require("node:fs").writeFileSync("api/generated", "input")'] };
  const { pipeline, put } = await repo(t, { web: { ...web, paths: ['web'] }, api: { ...step, paths: ['api'] } });
  await put('web/modified');

  await assert.rejects(pipeline.run('all', { affectedBase: 'HEAD' }), /newly affected: api/);
});

test('configuration changes affect every suite, even with no matching source paths', async t => {
  const { pipeline, base } = await repo(t, { web: { ...step, paths: ['web'] }, api: { ...step, paths: ['api'] } });
  await pipeline.configure({ suites: { web: { ...step, paths: ['web', 'shared'] }, api: { ...step, paths: ['api'] } } }, text => {
    assert.match(text, /- paths: web\n\+ paths: web shared/);
    return true;
  });

  assert.deepEqual(names(await pipeline.run('all', { affectedBase: base })), ['web', 'api']);
});

test('invalid comparisons cannot look like successful empty runs', async t => {
  const { pipeline } = await repo(t, { web: { ...step, paths: ['web'] } });

  for (const affectedBase of ['missing-ref', '--help', '']) {
    await assert.rejects(pipeline.run('all', { affectedBase }), /affected.*base/i);
  }
  await assert.rejects(pipeline.run('web', { affectedBase: 'HEAD' }), /all/);
  await assert.rejects(pipeline.run('all', { affectedBase: 'HEAD', automatic: true }), /manual/);
});

test('suite paths must be nonempty lists of literal repo-relative path prefixes', () => {
  for (const paths of [[], 'web', ['/absolute'], ['../web'], ['web/../api'], ['web/**'], ['web\\a'], ['.'], ['web/']]) {
    assert.throws(() => validateConfig({ suites: { web: { ...step, paths } } }), /paths/);
  }
  assert.throws(() => validateConfig({ suites: { web: { jobs: { unit: { ...step, paths: ['web'] } } } } }), /paths/);
});
