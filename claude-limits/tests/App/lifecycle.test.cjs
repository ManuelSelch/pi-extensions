const { beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

let handlers, statuses, timers, writes, ctx;
beforeEach(() => {
  handlers = {};
  statuses = [];
  timers = new Set();
  writes = [];
  const code = ts.transpileModule(readFileSync(join(__dirname, '../../index.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module, exports: module.exports,
    require(id) {
      if (id === '@earendil-works/pi-coding-agent') return { getAgentDir: () => '/test-agent' };
      if (id === 'node:fs') return {
        readFileSync: () => JSON.stringify({ headers: { 'anthropic-ratelimit-unified-5h-utilization': '0.75' } }),
        writeFileSync: (_path, text) => writes.push(JSON.parse(text)),
      };
      return require(id);
    },
    setInterval(callback) { timers.add(callback); return callback; },
    clearInterval(timer) { timers.delete(timer); },
  });
  module.exports.default({ on: (event, handler) => { handlers[event] = handler; } });
  ctx = {
    hasUI: false, mode: 'json', model: { provider: 'anthropic' },
    ui: {
      get theme() { throw new Error('Theme not initialized. Call initTheme() first.'); },
      setStatus: (...args) => statuses.push(args),
    },
  };
});

test('headless lifecycle does not touch UI or start a refresh timer', () => {
  handlers.session_start({}, ctx);
  handlers.model_select({}, ctx);
  handlers.after_provider_response({ headers: { 'anthropic-ratelimit-unified-7d-utilization': '0.5' } }, ctx);
  handlers.session_shutdown({}, ctx);

  assert.deepEqual(statuses, []);
  assert.equal(timers.size, 0);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].headers['anthropic-ratelimit-unified-5h-utilization'], '0.75');
  assert.equal(writes[0].headers['anthropic-ratelimit-unified-7d-utilization'], '0.5');
});

test('RPC publishes plain status without reading a terminal theme', () => {
  ctx.hasUI = true;
  ctx.mode = 'rpc';

  handlers.session_start({}, ctx);

  assert.deepEqual(statuses.at(-1), ['claude-limits', 'claude 5h:25%']);
  assert.equal(timers.size, 1);
  handlers.session_shutdown({}, ctx);
  assert.equal(timers.size, 0);
  assert.deepEqual(statuses.at(-1), ['claude-limits', undefined]);
});

test('TUI retains colors, refresh, model selection and cleanup', () => {
  ctx.hasUI = true;
  ctx.mode = 'tui';
  Object.defineProperty(ctx.ui, 'theme', { value: { fg: (color, text) => `[${color}]${text}` } });

  handlers.session_start({}, ctx);
  handlers.session_start({}, ctx);

  assert.equal(timers.size, 1);
  assert.deepEqual(statuses.at(-1), ['claude-limits', 'claude 5h:[warning]25%']);
  handlers.after_provider_response({ headers: { 'anthropic-ratelimit-unified-5h-utilization': '0.95' } }, ctx);
  assert.deepEqual(statuses.at(-1), ['claude-limits', 'claude 5h:[error]5%']);
  const refresh = [...timers][0];
  refresh();
  assert.deepEqual(statuses.at(-1), ['claude-limits', 'claude 5h:[error]5%']);
  ctx.model = { provider: 'openai' };
  handlers.model_select({}, ctx);
  assert.deepEqual(statuses.at(-1), ['claude-limits', undefined]);
  handlers.session_shutdown({}, ctx);
  handlers.session_shutdown({}, ctx);
  assert.equal(timers.size, 0);
});
