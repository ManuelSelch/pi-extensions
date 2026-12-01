const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const source = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require(id) {
      if (id === '@earendil-works/pi-coding-agent') return {};
      return require(id);
    },
  });
  return module.exports;
}

const { isClaudeModel, rateLimitHeaders, resetDate, resetCountdown, renderUsage } = load();

const plain = { fg: (_color, text) => text };
const colored = { fg: (color, text) => `[${color}]${text}` };
const NOW = new Date('2026-03-02T15:00:00');

test('treats only Claude providers as using the plan', () => {
  assert.equal(isClaudeModel({ provider: 'claude-bridge' }), true);
  assert.equal(isClaudeModel({ provider: 'anthropic' }), true);
  assert.equal(isClaudeModel({ provider: 'openai-codex' }), false);
  assert.equal(isClaudeModel(undefined), false);
});

test('keeps only rate-limit headers and lowercases their names', () => {
  const headers = rateLimitHeaders({
    'Anthropic-Ratelimit-Unified-5h-Utilization': '0.5',
    'Anthropic-Ratelimit-Unified-7d-Reset': '1772000000',
    'Content-Type': 'application/json',
  });

  assert.deepEqual(JSON.parse(JSON.stringify(headers)), {
    'anthropic-ratelimit-unified-5h-utilization': '0.5',
    'anthropic-ratelimit-unified-7d-reset': '1772000000',
  });
});

test('ignores missing and unrelated headers', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(rateLimitHeaders(undefined))), {});
  assert.deepEqual(JSON.parse(JSON.stringify(rateLimitHeaders({ 'X-RateLimit-Limit': '10' }))), {});
});

test('parses unix seconds, milliseconds and ISO dates', () => {
  assert.equal(resetDate('1772000000').getTime(), 1772000000 * 1000);
  assert.equal(resetDate('1772000000000').getTime(), 1772000000000);
  assert.equal(resetDate('2026-03-02T14:30:00.000Z').toISOString(), '2026-03-02T14:30:00.000Z');
});

test('has no date for missing or unparseable values', () => {
  assert.equal(resetDate(undefined), null);
  assert.equal(resetDate(''), null);
  assert.equal(resetDate('not a date'), null);
});

const at = time => `2026-03-02T${time}:00`;
const window = (key, utilization, reset) => ({
  [`anthropic-ratelimit-unified-${key}-utilization`]: utilization,
  ...(reset ? { [`anthropic-ratelimit-unified-${key}-reset`]: reset } : {}),
});

test('counts down to the reset in days, hours and minutes', () => {
  assert.equal(resetCountdown(new Date(at('20:00')), NOW), '5h');
  assert.equal(resetCountdown(new Date(at('16:30')), NOW), '1h30m');
  assert.equal(resetCountdown(new Date(at('15:12')), NOW), '12m');
  assert.equal(resetCountdown(new Date('2026-03-04T11:00:00'), NOW), '1d20h');
  assert.equal(resetCountdown(new Date('2026-03-03T15:05:00'), NOW), '1d5m');
});

test('hides the status until a window is known', () => {
  assert.equal(renderUsage({}, plain, NOW), undefined);
});

test('shows the remaining share of a window and its reset countdown', () => {
  const text = renderUsage(window('5h', '0.24', at('20:00')), plain, NOW);

  assert.equal(text, 'claude 76% ↻ 5h');
});

test('rounds the remaining share to a whole percent', () => {
  const text = renderUsage(window('5h', '0.426', at('20:00')), plain, NOW);

  assert.equal(text, 'claude 57% ↻ 5h');
});

test('labels a window by name when its reset is unknown', () => {
  assert.equal(renderUsage(window('5h', '0.24'), plain, NOW), 'claude 5h:76%');
});

test('treats a window whose reset has passed as full again', () => {
  const text = renderUsage(window('5h', '0.99', at('14:00')), plain, NOW);

  assert.equal(text, 'claude 5h:100%');
});

test('colors a window by how little is left', () => {
  const remaining = utilization => renderUsage(window('5h', utilization, at('20:00')), colored, NOW);

  assert.equal(remaining('0.42'), 'claude [text]58% ↻ 5h');
  assert.equal(remaining('0.75'), 'claude [warning]25% ↻ 5h');
  assert.equal(remaining('0.95'), 'claude [error]5% ↻ 5h');
});

test('lists both windows like the Codex usage label', () => {
  const text = renderUsage(
    { ...window('5h', '0', at('20:00')), ...window('7d', '1', '2026-03-04T11:00:00') },
    plain,
    NOW,
  );

  assert.equal(text, 'claude 100% ↻ 5h · 0% ↻ 1d20h');
});
