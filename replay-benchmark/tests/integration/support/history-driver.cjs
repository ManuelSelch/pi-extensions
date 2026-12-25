const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { once } = require("node:events");

class HistoryDriver {
  static async start(t) {
    const { createHistoryServer } = await import("../../../history/server.ts");
    const dir = await fs.mkdtemp(join(tmpdir(), "pi-history-test-"));
    const results = join(dir, "results");
    const assets = join(dir, "web");
    await fs.mkdir(results);
    await fs.mkdir(assets);
    await fs.writeFile(join(assets, "index.html"), "<h1>Replay runs</h1>");
    const server = createHistoryServer({ results, assets });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const driver = new HistoryDriver(dir, results, assets, server);
    t.after(async () => {
      await driver.close();
      await fs.rm(dir, { recursive: true, force: true });
    });
    return driver;
  }

  constructor(dir, results, assets, server) {
    Object.assign(this, { dir, results, assets, server, url: `http://127.0.0.1:${server.address().port}` });
  }

  async close() {
    await this.server.stopComparisons();
    if (this.server.listening) await new Promise(resolve => this.server.close(resolve));
  }

  async restart(piChat) {
    await this.close();
    const { createHistoryServer } = await import("../../../history/server.ts");
    this.server = createHistoryServer({ results: this.results, assets: this.assets, piChat });
    this.server.listen(0, "127.0.0.1");
    await once(this.server, "listening");
    this.url = `http://127.0.0.1:${this.server.address().port}`;
  }

  async writeAttempt(where, outcome, recordedAt, agent, usage) {
    await fs.mkdir(where);
    await fs.writeFile(join(where, "result.json"), JSON.stringify({
      scenario: "ext-1", profile: "baseline", recordedAt, outcome, agent, usage,
      error: "/private/path/token", artifactDir: "/private/path", checks: [{ id: "acceptance", outcome: "passed", error: "secret" }],
    }));
    await fs.writeFile(join(where, "events.jsonl"), "private transcript");
  }

  async savePassedAttempt() {
    await this.writeAttempt(join(this.results, "passed"), "passed", "2026-12-24T11:00:00Z", { elapsedMs: 2000 }, {
      estimatedCostUsd: 0.02, peakPromptTokens: 800, turns: 2,
      input: 800, cacheRead: 1200, cacheWrite: 0, contextEdits: 0, complete: true,
    });
  }
  async saveFailedAttempt() {
    await this.writeAttempt(join(this.results, "failed"), "agent_failed", "2026-12-24T12:00:00Z", { elapsedMs: 3, error: "secret" }, { estimatedCostUsd: null, peakPromptTokens: null, turns: 0 });
  }
  async savePromptMetricAttempts() {
    await this.savePassedAttempt();
    const usage = { estimatedCostUsd: 0.02, peakPromptTokens: 800, turns: 2, input: 800, cacheRead: 1200, cacheWrite: 0 };
    await this.writeAttempt(join(this.results, "reported"), "passed", "2026-12-24T11:05:00Z", undefined, {
      ...usage, complete: true, totalPromptTokens: 2000, averagePromptTokensAfterFirst: 500,
    });
    await this.writeAttempt(join(this.results, "partial"), "passed", "2026-12-24T11:10:00Z", undefined, { ...usage, complete: false });
    await this.writeAttempt(join(this.results, "zero"), "passed", "2026-12-24T11:15:00Z", undefined, {
      ...usage, input: 0, cacheRead: 0, peakPromptTokens: 0, complete: true, totalPromptTokens: 0, averagePromptTokensAfterFirst: 0,
    });
  }
  async saveIncompleteAttempt() { await fs.mkdir(join(this.results, "in-progress")); }
  async saveUnreadableAttempt() {
    const folder = join(this.results, "bad");
    await fs.mkdir(folder);
    await fs.writeFile(join(folder, "result.json"), "{bad");
  }
  async linkExternalAttempt() {
    const outside = join(this.dir, "outside");
    await this.writeAttempt(outside, "passed", "2026-12-24T13:00:00Z");
    await fs.symlink(outside, join(this.results, "linked-directory"));
    const folder = join(this.results, "linked-file");
    await fs.mkdir(folder);
    await fs.symlink(join(outside, "result.json"), join(folder, "result.json"));
  }

  async getHistory() {
    const response = await fetch(`${this.url}/api/runs`);
    assert.equal(response.status, 200);
    return response.json();
  }
  async shouldListOnlyPublicMetrics() {
    const { runs, skipped } = await this.getHistory();
    assert.equal(skipped, 0);
    assert.deepEqual(runs.map(r => [r.id, r.outcome, r.estimatedCostUsd, r.peakPromptTokens, r.elapsedMs]), [
      ["failed", "agent_failed", null, null, 3], ["passed", "passed", 0.02, 800, 2000],
    ]);
    assert.deepEqual(runs.map(r => [r.input, r.cacheRead, r.cacheWrite, r.contextEdits, r.usageComplete]), [
      [null, null, null, null, null], [800, 1200, 0, 0, true],
    ]);
    assert.ok(!JSON.stringify(runs).match(/private|secret|artifactDir/));
    assert.ok(runs.every(run => run.profileName === null));
  }
  async shouldShowSavedProfileNames(attempts) {
    const { runs } = await this.getHistory();
    assert.deepEqual(attempts.map(({ runId }) => {
      const row = runs.find(run => run.id === runId);
      return [row.profile, row.profileName];
    }), [["baseline", "Fixture baseline"], ["candidate", "Fixture pruning"]]);
  }
  async shouldListKnownPromptTotals() {
    const { runs, skipped } = await this.getHistory();
    assert.equal(skipped, 0);
    assert.deepEqual(runs.map(r => [r.id, r.totalPromptTokens]), [
      ["zero", 0], ["partial", null], ["reported", 2000], ["passed", 2000],
    ]);
    assert.ok(runs.every(run => !Object.hasOwn(run, "averagePromptTokensAfterFirst")));
  }
  async shouldReportOneSkippedRecord() {
    assert.deepEqual(await this.getHistory(), { runs: [], skipped: 1 });
  }
  async frameAncestors() {
    const page = await fetch(this.url);
    assert.equal(page.status, 200);
    return page.headers.get("content-security-policy")?.match(/(?:^|; )frame-ancestors ([^;]+)/)?.[1];
  }

  async shouldRejectWritesFrom(origin) {
    const response = await fetch(`${this.url}/api/comparisons`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(response.status, 403);
  }

  async shouldOnlyServeDashboardAndReadOnlyHistory() {
    const page = await fetch(this.url);
    assert.match(await page.text(), /Replay runs/);
    const logs = await fetch(`${this.url}/passed/events.jsonl`);
    assert.equal(logs.status, 404);
    const launch = await fetch(`${this.url}/api/runs`, { method: "POST" });
    assert.equal(launch.status, 405);
  }
}

module.exports = { HistoryDriver };
