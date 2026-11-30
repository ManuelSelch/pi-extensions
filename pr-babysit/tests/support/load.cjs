const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(options = {}) {
  const source = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const written = [];
  const locks = options.locks ?? new Set();
  vm.runInNewContext(code, {
    module, exports: module.exports, setTimeout: options.setTimeout ?? setTimeout, clearTimeout, AbortController, Date,
    require(id) {
      if (id === 'node:os') return { homedir: () => options.home ?? '/home/test' };
      if (id === 'node:fs') return options.realFs ?? {
        mkdirSync(path, opts) {
          if (opts?.recursive) return;
          if (locks.has(path)) throw Object.assign(new Error('locked'), { code: 'EEXIST' });
          locks.add(path);
        },
        rmSync: path => locks.delete(path),
        readFileSync() {
          if (options.missingConfig) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
          const config = options.config ?? JSON.stringify({ verify: ['verify-repo'] });
          try { return JSON.stringify({ repositories: { '/src/studio': JSON.parse(config) } }); }
          catch { return config; }
        },
        writeFileSync: (path, text) => written.push({ path, text }),
      };
      if (id === '@earendil-works/pi-coding-agent') return {};
      return require(id);
    },
  });
  return { ...module.exports, written };
}

module.exports = { load };
