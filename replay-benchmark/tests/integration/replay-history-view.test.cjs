const assert = require("node:assert/strict");
const { test } = require("node:test");

const runs = [
  { id: "cold-latest", scenario: "Dispatch", profile: "pruning" },
  { id: "pickup-latest", scenario: "Pickup", profile: "baseline" },
  { id: "cold-previous", scenario: "Dispatch", profile: "baseline" },
  { id: "pickup-previous", scenario: "Pickup", profile: "pruning" },
  { id: "workflow-latest", scenario: "Workflow", profile: "stock" },
];

test("all scenarios keep separate plots and match attempt numbers in the combined table", async () => {
  const { buildHistoryView } = await import("../../history/domain/history-view.ts");
  const view = buildHistoryView(runs, null, null);

  assert.equal(view.scenario, null);
  assert.deepEqual(view.shown, runs);
  assert.deepEqual(view.charts.map(({ scenario, attempts }) => [
    scenario, attempts.map(({ run, number }) => [run.id, number]),
  ]), [
    ["Dispatch", [["cold-latest", 5], ["cold-previous", 3]]],
    ["Pickup", [["pickup-latest", 4], ["pickup-previous", 2]]],
    ["Workflow", [["workflow-latest", 1]]],
  ]);
});

test("profile filters can span scenarios without changing profile colors", async () => {
  const { buildHistoryView } = await import("../../history/domain/history-view.ts");
  const all = buildHistoryView(runs, null, "pruning");
  const one = buildHistoryView(runs, "Pickup", "pruning");

  assert.deepEqual(all.shown.map(run => run.id), ["cold-latest", "pickup-previous"]);
  assert.deepEqual(all.charts.map(chart => chart.scenario), ["Dispatch", "Pickup"]);
  assert.deepEqual(one.shown.map(run => run.id), ["pickup-previous"]);
  assert.deepEqual(one.colorProfiles, all.colorProfiles);
  assert.deepEqual(one.availableProfiles, ["baseline", "pruning"]);
});

test("the newest scenario is the default and stale filters still show available attempts", async () => {
  const { buildHistoryView } = await import("../../history/domain/history-view.ts");
  const initial = buildHistoryView(runs, undefined, null);
  assert.equal(initial.scenario, "Dispatch");
  assert.deepEqual(initial.shown.map(run => run.id), ["cold-latest", "cold-previous"]);

  const stale = buildHistoryView(runs, "missing", "stock");
  assert.equal(stale.scenario, "Dispatch");
  assert.equal(stale.profile, null);
  assert.deepEqual(stale.shown, initial.shown);
  assert.deepEqual(buildHistoryView([], null, null).charts, []);
});
