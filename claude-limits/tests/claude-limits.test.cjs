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

const { isClaudeModel, rateLimitHeaders, resetDate, resetText, renderUsage } = load();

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

test('shows a clock time for today and a weekday for another day', () => {
  assert.equal(resetText(new Date('2026-03-02T14:30:00'), NOW), '14:30');
  assert.equal(resetText(new Date('2026-03-03T09:00:00'), NOW), 'Di 09:00');
  assert.equal(resetText(null, NOW), '');
});

test('hides the status until a window is known', () => {
  assert.equal(renderUsage({}, plain, NOW), undefined);
});

test('renders only the windows present in the headers', () => {
  const text = renderUsage({ 'anthropic-ratelimit-unified-5h-utilization': '0.42' }, plain, NOW);

  assert.equal(text, '5h 42%');
});

test('rounds utilization to a whole percent', () => {
  const text = renderUsage({ 'anthropic-ratelimit-unified-5h-utilization': '0.426' }, plain, NOW);

  assert.equal(text, '5h 43%');
});

test('colors a window by how full it is', () => {
  const header = value => ({ 'anthropic-ratelimit-unified-5h-utilization': value });

  assert.equal(renderUsage(header('0.42'), colored, NOW), '[muted]5h [text]42%');
  assert.equal(renderUsage(header('0.75'), colored, NOW), '[muted]5h [warning]75%');
  assert.equal(renderUsage(header('0.95'), colored, NOW), '[muted]5h [error]95%');
});

test('hides the reset time while a window is below the warning level', () => {
  const text = renderUsage(
    {
      'anthropic-ratelimit-unified-5h-utilization': '0.42',
      'anthropic-ratelimit-unified-5h-reset': '2026-03-02T18:30:00',
    },
    plain,
    NOW,
  );

  assert.equal(text, '5h 42%');
});

test('shows the reset time once a window reaches the warning level', () => {
  const text = renderUsage(
    {
      'anthropic-ratelimit-unified-7d-utilization': '0.82',
      'anthropic-ratelimit-unified-7d-reset': '2026-03-03T09:00:00',
    },
    plain,
    NOW,
  );

  assert.equal(text, '7d 82% Di 09:00');
});

test('marks a window whose reset has passed as stale instead of showing the old figure', () => {
  const text = renderUsage(
    {
      'anthropic-ratelimit-unified-5h-utilization': '0.99',
      'anthropic-ratelimit-unified-5h-reset': '2026-03-02T14:00:00',
    },
    plain,
    NOW,
  );

  assert.equal(text, '5h –');
});

test('lists both windows without a middle-dot separator', () => {
  const text = renderUsage(
    {
      'anthropic-ratelimit-unified-5h-utilization': '0.42',
      'anthropic-ratelimit-unified-5h-reset': '2026-03-02T18:30:00',
      'anthropic-ratelimit-unified-7d-utilization': '0.08',
      'anthropic-ratelimit-unified-7d-reset': '2026-03-03T09:00:00',
    },
    plain,
    NOW,
  );

  assert.equal(text, '5h 42% | 7d 8%');
});
