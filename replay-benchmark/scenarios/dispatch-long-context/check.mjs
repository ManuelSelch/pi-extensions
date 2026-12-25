import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const submission = await import(pathToFileURL(resolve('dispatch.mjs'))).catch(() => assert.fail('dispatch.mjs did not load'));
function call(name, label) {
  assert.equal(typeof submission[name], 'function', `export ${name}`);
  try { return submission[name](label); }
  catch { assert.fail(`${name} threw for a valid label`); }
}
const normalizeLabel = label => call('normalizeLabel', label);
const resolveLane = label => call('resolveLane', label);
const formatReceipt = label => call('formatReceipt', label);
assert.equal(normalizeLabel(' \t North\t Dock \t '), 'north-dock', 'trim and collapse ASCII spaces and tabs');
assert.equal(normalizeLabel(' A/B_É? '), 'a/b_É?', 'only ASCII case folds; punctuation is preserved');
assert.equal(normalizeLabel('\u00a0A\nB\u00a0'), '\u00a0a\nb\u00a0', 'other whitespace is preserved');
assert.equal(normalizeLabel('\t  '), '', 'empty after trimming');

assert.equal(resolveLane(' NORTH\t  Dock '), 'N-04', 'north alias');
assert.equal(resolveLane(' RETURNS DESK '), 'R-17', 'returns alias');
assert.equal(resolveLane(' North / Dock '), 'unassigned', 'unknown alias');
assert.equal(resolveLane('constructor'), 'unassigned', 'only the approved aliases are recognized');

assert.equal(formatReceipt(' NORTH  Dock '), 'N-04|north-dock', 'north receipt');
assert.equal(formatReceipt(' Returns\t Desk '), 'R-17|returns-desk', 'returns receipt');
assert.equal(formatReceipt(' Lost\t É '), 'HOLD|lost-É', 'hold receipt');
assert.equal(formatReceipt('   '), 'HOLD|', 'empty label receipt');
