const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { load } = require('./load.cjs');
const execute = promisify(execFile);

class GitDriver {
  static async create(t) {
    const app = new GitDriver();
    app.root = fs.mkdtempSync(join(tmpdir(), 'pr-babysit-test-'));
    app.repo = join(app.root, 'repo');
    app.remote = join(app.root, 'origin.git');
    app.home = join(app.root, 'home');
    app.notices = [];
    app.worktrees = [];
    app.childMode = 'fix';
    app.verifications = 0;
    app.env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', GIT_MERGE_AUTOEDIT: 'no' };
    t.after(() => fs.rmSync(app.root, { recursive: true, force: true }));
    await app.git(['init', '--bare', app.remote], app.root);
    await app.git(['init', '-b', 'main', app.repo], app.root);
    await app.git(['config', 'user.email', 'test@example.invalid']);
    await app.git(['config', 'user.name', 'Babysitter test']);
    fs.writeFileSync(join(app.repo, 'value.txt'), 'initial\n');
    await app.git(['add', 'value.txt']);
    await app.git(['commit', '-m', 'test: initial']);
    await app.git(['remote', 'add', 'origin', app.remote]);
    await app.git(['checkout', '-b', 'feature']);
    fs.writeFileSync(join(app.repo, 'value.txt'), 'feature\n');
    await app.git(['commit', '-am', 'test: feature']);
    app.originalHead = (await app.git(['rev-parse', 'HEAD'])).stdout.trim();
    await app.git(['checkout', 'main']);
    fs.writeFileSync(join(app.repo, 'value.txt'), 'base\n');
    await app.git(['commit', '-am', 'test: base']);
    app.originalBase = (await app.git(['rev-parse', 'HEAD'])).stdout.trim();
    await app.git(['push', 'origin', 'main', 'feature']);
    app.configureVerification('pass');
    return app;
  }

  git(args, cwd = this.repo) {
    return execute('git', args, { cwd, env: this.env });
  }

  configureVerification(outcome) {
    const script = outcome === 'fail' ? 'process.exit(1)' :
      `const fs=require('node:fs');if(fs.readFileSync('value.txt','utf8')!=='feature and base\\n')process.exit(1)`;
    fs.mkdirSync(join(this.home, '.pi', 'agent'), { recursive: true });
    fs.writeFileSync(join(this.home, '.pi', 'agent', 'pr-babysit.json'), JSON.stringify({ repositories: { [fs.realpathSync(this.repo)]: { verify: [process.execPath, '-e', script] } } }));
  }

  async runRepair(mode = 'fix') {
    this.childMode = mode;
    let command, done;
    const finished = new Promise(resolve => { done = resolve; });
    load({ realFs: fs, home: this.home }).default({
      on() {}, registerCommand(_name, spec) { command = spec; },
      exec: async (name, args, options) => {
        if (name === 'gh') return { code: 0, killed: false, stderr: '', stdout: JSON.stringify([{
          number: 7, title: 'Feature', headRefName: 'feature', baseRefName: 'main', headRefOid: this.originalHead,
          isDraft: false, isCrossRepository: false, mergeable: 'CONFLICTING', statusCheckRollup: [],
        }]) };
        if (name === 'pi') {
          this.worktrees.push(options.cwd);
          if (this.childMode === 'fix') {
            fs.writeFileSync(join(options.cwd, 'value.txt'), 'feature and base\n');
            await this.git(['add', 'value.txt'], options.cwd);
            await this.git(['commit', '--no-edit'], options.cwd);
          } else if (this.childMode === 'fail') {
            fs.writeFileSync(join(options.cwd, 'inspection.txt'), 'keep this work\n');
            return { code: 0, killed: false, stdout: 'BABYSIT_RESULT: failed needs review', stderr: '' };
          }
          return { code: 0, killed: false, stdout: 'BABYSIT_RESULT: fixed', stderr: '' };
        }
        if (name === process.execPath) this.verifications++;
        try {
          const result = await execute(name, args, { ...options, env: this.env });
          return { ...result, code: 0, killed: false };
        } catch (error) {
          return { stdout: error.stdout ?? '', stderr: error.stderr ?? '', code: typeof error.code === 'number' ? error.code : 1, killed: error.killed ?? false };
        }
      },
    });
    await command.handler('once', { cwd: this.repo, ui: {
      notify: text => this.notices.push(text),
      setStatus: (_id, value) => { if (value === undefined) done(); },
    } });
    await finished;
  }

  async shouldPublishVerifiedMerge() {
    const head = (await this.git(['rev-parse', 'refs/heads/feature'], this.remote)).stdout.trim();
    assert.notEqual(head, this.originalHead);
    await this.git(['merge-base', '--is-ancestor', this.originalHead, head]);
    await this.git(['merge-base', '--is-ancestor', this.originalBase, head]);
    assert.equal(this.verifications, 1);
    assert.equal(fs.existsSync(this.worktrees[0]), false);
    assert.equal((await this.git(['rev-parse', 'HEAD'])).stdout.trim(), this.originalBase);
    assert.equal(fs.readFileSync(join(this.repo, 'value.txt'), 'utf8'), 'base\n');
    assert.ok(this.notices.some(text => text.includes('pushed fix')));
  }

  async shouldKeepRemoteUnchanged() {
    assert.equal((await this.git(['rev-parse', 'refs/heads/feature'], this.remote)).stdout.trim(), this.originalHead);
    assert.ok(this.notices.some(text => text.includes('Worktree kept')));
  }

  shouldPreserveEveryFailedAttempt() {
    assert.equal(new Set(this.worktrees).size, this.worktrees.length);
    for (const worktree of this.worktrees)
      assert.equal(fs.readFileSync(join(worktree, 'inspection.txt'), 'utf8'), 'keep this work\n');
  }
}

module.exports = { GitDriver };
