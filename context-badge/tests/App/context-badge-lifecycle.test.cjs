const { beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

let handlers, statuses, ctx, usage;
beforeEach(() => {
  handlers = {};
  statuses = [];
  usage = { tokens: 9500, contextWindow: 10000, percent: 95 };
  const code = ts.transpileModule(readFileSync(join(__dirname, '../../index.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports });
  module.exports.default({ on: (event, handler) => { handlers[event] = handler; } });
  ctx = {
    hasUI: false, mode: 'json',
    sessionManager: { getSessionId: () => 'child' },
    getContextUsage: () => usage,
    ui: {
      get theme() { throw new Error('Theme not initialized. Call initTheme() first.'); },
      setStatus: (...args) => statuses.push(args),
    },
  };
});

test('headless lifecycle never accesses the theme or publishes statuses', () => {
  for (const handler of Object.values(handlers)) handler({}, ctx);

  assert.deepEqual(statuses, []);
});

test('RPC publishes plain context usage without reading a terminal theme', () => {
  ctx.hasUI = true;
  ctx.mode = 'rpc';

  handlers.session_start({}, ctx);

  assert.deepEqual(statuses.at(-1), ['context-badge.child', '9.5k / 10k · 95%']);
  handlers.session_shutdown({}, ctx);
  assert.deepEqual(statuses.at(-1), ['context-badge.child', undefined]);
});

test('TUI retains colors and refreshes on settlement, compaction and model selection', () => {
  ctx.hasUI = true;
  ctx.mode = 'tui';
  Object.defineProperty(ctx.ui, 'theme', { value: { fg: (color, text) => `[${color}]${text}` } });

  handlers.session_start({}, ctx);

  assert.deepEqual(statuses.at(-1), ['context-badge.child', '[error]9.5k / 10k · 95%']);
  usage = { tokens: 7500, contextWindow: 10000, percent: 75 };
  handlers.agent_settled({}, ctx);
  assert.deepEqual(statuses.at(-1), ['context-badge.child', '[warning]7.5k / 10k · 75%']);
  usage = { tokens: null, contextWindow: 10000, percent: null };
  handlers.session_compact({}, ctx);
  assert.deepEqual(statuses.at(-1), ['context-badge.child', undefined]);
  usage = { tokens: 1000, contextWindow: 20000, percent: 5 };
  handlers.model_select({}, ctx);
  assert.deepEqual(statuses.at(-1), ['context-badge.child', '1.0k / 20k · 5%']);
  handlers.session_shutdown({}, ctx);
  assert.deepEqual(statuses.at(-1), ['context-badge.child', undefined]);
});
