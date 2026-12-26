const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtemp, mkdir, writeFile, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

class ComparisonDriver {
  static async prepare(history, { wait = false, usage = false } = {}) {
    const driver = new ComparisonDriver(history);
    const folder = await mkdtemp(join(history.dir, 'dispatch-'));
    const repo = join(folder, 'repository');
    await mkdir(repo);
    const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
    git('init', '-q');
    await writeFile(join(repo, 'answer'), 'correct');
    git('add', 'answer');
    git('-c', 'user.name=Replay', '-c', 'user.email=replay@example.test', 'commit', '-qm', 'Fixture');
    driver.prompt = join(folder, 'prompt.md');
    await writeFile(driver.prompt, 'Keep the right answer');
    const accounting = usage ? `,usage:{input:20,output:4,cacheRead:10,cacheWrite:5,cost:{total:0.02}}` : '';
    const complete = `console.log(JSON.stringify({type:'message_end',message:{role:'assistant',stopReason:'stop'${accounting}}}));\nconsole.log(JSON.stringify({type:'agent_settled',aborted:false}));`;
    const agent = join(folder, 'agent.cjs');
    driver.started = join(folder, 'started');
    const behavior = wait ? `fs.appendFileSync(${JSON.stringify(driver.started)}, 'started\\n'); setInterval(() => {}, 50);` : complete;
    await writeFile(agent, `const fs=require('node:fs'); if(process.env.REPLAY_FIXTURE_MODE==='bad') fs.writeFileSync('answer','wrong'); if(process.env.REPLAY_FIXTURE_MODE==='broken') process.exit(1); ${behavior}`);
    const grader = join(folder, 'grader.cjs');
    await writeFile(grader, `if(process.argv[2]==='broken') process.exit(3); if(require('node:fs').readFileSync('answer','utf8')!=='correct') process.exit(10);`);
    const config = async (name, value) => {
      const path = join(folder, `${name}.json`);
      await writeFile(path, JSON.stringify(value));
      return path;
    };
    const scenarios = [];
    for (const [id, grading] of [['dispatch', 'normal'], ['dispatch-broken', 'broken']]) {
      const file = await config(id, { id, repository: repo, start: git('rev-parse', 'HEAD'), prompt: driver.prompt, timeoutSeconds: 30,
        checks: [{ id: 'dispatch-contract', command: [process.execPath, grader, grading], timeoutSeconds: 5, failureExitCode: 10 }] });
      scenarios.push({ file, name: id, condition: 'Cold cache', use: 'To check retained rules', checks: 'Labels, lanes and receipts', limits: 'Not warm-cache performance', dependencies: [] });
    }
    const profiles = [];
    for (const [id, mode] of [['baseline', 'ok'], ['candidate', 'bad'], ['broken', 'broken']]) {
      const file = await config(id, { id, command: [process.execPath, '{profileDir}/agent.cjs'], env: { REPLAY_FIXTURE_MODE: mode } });
      const name = { baseline: 'Fixture baseline', candidate: 'Fixture pruning', broken: 'Broken fixture' }[id];
      profiles.push({ file, name, settings: { Provider: 'local', Model: 'Fixture', Thinking: 'off', Policy: mode }, dependencies: [] });
    }
    driver.scenarioFile = scenarios[0].file;
    driver.candidateFile = profiles[1].file;
    driver.catalogFile = join(history.results, '.replay-comparison-catalog.json');
    await writeFile(driver.catalogFile, JSON.stringify({ scenarios, profiles }));
    return driver;
  }
  constructor(history) { this.history = history; }
  async request(path, body, origin = this.history.url.replace(/\/$/, '')) {
    const response = await fetch(new URL(`/api${path}`, this.history.url), body === undefined ? {} : {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }
  async selection({ scenario = 'dispatch', baseline = 'baseline', candidate = 'candidate', perProfile = 1 } = {}) {
    const { status, data } = await this.request('/comparison-catalog');
    assert.equal(status, 200);
    assert.ok(!JSON.stringify(data).match(/\.cjs|repository|command|timeoutSeconds/));
    const ref = (items, id) => ({ id, revision: items.find(item => item.id === id).revision });
    return { scenario: ref(data.scenarios, scenario), baseline: ref(data.profiles, baseline), candidate: ref(data.profiles, candidate), perProfile };
  }
  async launch(options) {
    const { status, data } = await this.request('/comparisons', await this.selection(options));
    assert.equal(status, 201);
    return data;
  }
  async waitFor(id, state) {
    for (let i = 0; i < 160; i++) {
      const { status, data } = await this.request(`/comparisons/${id}`);
      assert.equal(status, 200);
      if (data.status === state) return data;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`Comparison did not reach ${state}`);
  }
  async waitForAgent() {
    for (let i = 0; i < 80; i++) {
      const started = await readFile(this.started, 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (started) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('Agent process did not start');
  }
  async snapshot(id) {
    return JSON.parse(await readFile(join(this.history.results, '.replay-comparisons', `${id}.json`), 'utf8'));
  }
}
module.exports = { ComparisonDriver };
