const { beforeEach, test } = require("node:test");
const { HistoryDriver } = require("./support/history-driver.cjs");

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
