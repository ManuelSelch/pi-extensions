const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile, rm, stat } = require('node:fs/promises');
const { dirname } = require('node:path');

let extension;
async function result(call) {
  extension ??= (await import('../../index.ts')).default;
  let handler;
  extension({ on: (_name, callback) => { handler = callback; } });
  return handler({ type: 'tool_result', toolName: 'codemode', toolCallId: 'test', input: {}, isError: false, ...call });
}
const text = text => ({ type: 'text', text });

test('oversized top-level codemode text is bounded and recoverable from a private file', async t => {
  const head = 'Script failed\n' + '🙂'.repeat(3_000);
  const tail = 'diagnostic-'.repeat(1_000) + '\nScript error: key not found';
  const image = { type: 'image', data: 'test', mimeType: 'image/png' };

  const preview = await result({ content: [text(head), image, text(tail)], isError: true });

  const output = preview.content[0].text;
  const path = output.match(/^Full codemode text: (.+)$/m)?.[1];
  assert.ok(path);
  t.after(() => rm(dirname(path), { recursive: true, force: true }));
  assert.equal((await stat(dirname(path))).mode & 0o777, 0o700);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal(await readFile(path, 'utf8'), `${head}\n\n${tail}`);
  assert.ok(Buffer.byteLength(output, 'utf8') <= 8_192);
  assert.match(output, /^Script failed/);
  assert.match(output, /Script error: key not found/);
  assert.doesNotMatch(output, /\uFFFD/);
  assert.deepEqual(preview.content.slice(1), [image]);
  assert.equal(Object.hasOwn(preview, 'isError'), false, 'do not override error flags');
  assert.equal(Object.hasOwn(preview, 'details'), false, 'do not override structured tool metadata');
});

test('a codemode result already shortened by Pi points to its original full log', async () => {
  const path = '/tmp/existing-codemode-result.txt';

  const preview = await result({ content: [text('x'.repeat(10_000))], details: { fullOutputPath: path } });

  assert.ok(preview.content[0].text.includes(`Full codemode text: ${path}`));
});

test('small output, source reads, and nested tool calls are unchanged', async () => {
  const big = [text('x'.repeat(10_000))];

  assert.equal(await result({ content: [text('small')] }), undefined);
  assert.equal(await result({ content: big, toolName: 'read' }), undefined);
  assert.equal(await result({ content: big, toolName: 'bash' }), undefined);
  assert.equal(await result({ content: big, parentToolCallId: 'outer' }), undefined);
});
