const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('../support/load.cjs');
const { validateConfig, resolveSteps, effectiveSteps, composePrompts, GuidesDraft, parseCommand } = load('domain/config.ts');

test('resolves arbitrary guides in configuration order without built-ins', () => {
  const resolved = resolveSteps({steps:{preview:{enabled:true},review:{prompt:'review.md'}}}, {steps:{custom:{enabled:true}}});
  assert.deepEqual(Object.keys(resolved), ['preview','review','custom']);
  assert.deepEqual(plain(resolveSteps()), {});
  assert.equal(resolved.review.enabled, false);
  assert.equal(resolved.review.prompt, 'review.md');
  assert.deepEqual(plain(resolved.review.skills), []);
});

test('inherits fields independently, retaining false, null, empty lists and provenance', () => {
  const result = resolveSteps({steps:{review:{enabled:true,prompt:'global.md',skills:['skill']}}}, {steps:{review:{enabled:false,prompt:null,skills:[]}}}, 'global.json', 'project.json');
  assert.equal(result.review.enabled, false);
  assert.equal(result.review.prompt, null);
  assert.deepEqual(plain(result.review.skills), []);
  assert.equal(result.review.sources.enabled, 'project.json');
  assert.equal(result.review.sources.skills, 'project.json');
});

test('validates the unversioned shape without mutating unknown fields', () => {
  const config = {note:1,steps:{review:{enabled:false, extra:'keep'}}};
  assert.equal(validateConfig(config, 'config.json'), config);
  for(const value of [null, [], {steps:[]}, {steps:{'Invalid Name':{}}}, {steps:{constructor:{}}}, {steps:{prototype:{}}}, {steps:{review:{enabled:'yes'}}}, {steps:{review:{prompt:''}}}, {steps:{review:{skills:[1]}}}]) {
    assert.throws(() => validateConfig(value, 'config.json'), /config.json/);
  }
});

test('applies session state without changing the configured base or adding unknown guides', () => {
  const base = resolveSteps({steps:{review:{enabled:true,prompt:'review.md'}}});
  const effective = effectiveSteps(base, {review:false,unknown:true});
  assert.equal(effective.review.enabled, false);
  assert.equal(effective.review.sources.enabled, 'session');
  assert.equal(base.review.enabled, true);
  assert.deepEqual(Object.keys(effective), ['review']);
});

test('composes individually owned guide blocks in configured order', () => {
  assert.equal(composePrompts({review:'review',check:'check'}), '<guide id="review">\n## review\nreview\n</guide>\n\n<guide id="check">\n## check\ncheck\n</guide>');
});

test('draft patches only changed enablement and cancels toggle round trips', () => {
  const draft = new GuidesDraft({steps:{review:{enabled:false}}}, {review:false,check:true}, {review:true,check:true});
  draft.toggle('review');
  assert.deepEqual(plain(draft.patch()), {review:true});
  draft.toggle('review');
  assert.deepEqual(plain(draft.patch()), {});
  draft.restore();
  assert.equal(draft.values().review, true);
  assert.deepEqual(plain(draft.patch()), {review:null});
});

test('commands use subcommands, not flags or manual on/off', () => {
  for (const command of ['project','global','session','status','preview']) assert.equal(parseCommand(command), command);
  for (const text of ['', 'local', '--global', 'on review']) assert.throws(() => parseCommand(text), /Usage/);
});
