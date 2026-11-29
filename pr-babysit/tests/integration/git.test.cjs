const { beforeEach, test } = require('node:test');
const { GitDriver } = require('../support/git-driver.cjs');

beforeEach(async t => { t.app = await GitDriver.create(t); });

test('publishes a verified conflict resolution without changing the primary checkout', async t => {
  await t.app.runRepair();
  await t.app.shouldPublishVerifiedMerge();
});

test('failed independent verification never updates the remote', async t => {
  t.app.configureVerification('fail');
  await t.app.runRepair();
  await t.app.shouldKeepRemoteUnchanged();
});

test('a success marker cannot publish an unfinished real merge', async t => {
  await t.app.runRepair('unfinished');
  await t.app.shouldKeepRemoteUnchanged();
});

test('restart preserves every failed worktree including untracked inspection files', async t => {
  await t.app.runRepair('fail');
  await t.app.runRepair('fail');
  await t.app.shouldKeepRemoteUnchanged();
  t.app.shouldPreserveEveryFailedAttempt();
});
