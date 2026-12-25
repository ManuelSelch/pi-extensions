import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { approveCodexEdit, planCodexEdit } from './codex-policy.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value) ?? 'undefined').digest('hex');

export function summarizePayload(payload, previous) {
  const { input, max_output_tokens: _size, previous_response_id: _continuation, ...settings } = payload;
  const state = { items: input.map(digest), settings: Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, digest(v)])) };
  let sharedPrefixItems = 0;
  while (previous && sharedPrefixItems < Math.min(previous.items.length, state.items.length)
    && previous.items[sharedPrefixItems] === state.items[sharedPrefixItems]) sharedPrefixItems++;
  const changedSettings = previous ? [...new Set([...Object.keys(previous.settings), ...Object.keys(state.settings)])]
    .filter(key => previous.settings[key] !== state.settings[key]).sort() : [];
  return { state, trace: { inputItems: state.items.length, previousItems: previous?.items.length ?? null, sharedPrefixItems, changedSettings } };
}

export function pinToolResult(entry) {
  return entry.type === 'message' && entry.message.role === 'toolResult' ? { id: entry.id, digest: digest(entry.message) } : null;
}

export function approvedProbeBatch(entries, pins, rates, estimatedPromptTokens) {
  const byId = new Map(entries.map(({ sourceEntry }) => [sourceEntry.id, sourceEntry]));
  const lines = new Map(entries.flatMap(({ sourceEntry, messages: [message] }) =>
    message?.content === undefined ? [] : [[sourceEntry.id, { id: sourceEntry.id, role: message.role, content: message.content }]]));
  const changes = [];
  for (const pin of pins) {
    const entry = byId.get(pin.id);
    if (!entry || pinToolResult(entry)?.digest !== pin.digest) return [];
    changes.push({ type: 'context_edit', targetId: pin.id, replacement: { content: [{ type: 'text', text: '[result removed]' }] } });
  }
  return approveCodexEdit(planCodexEdit(lines, rates, estimatedPromptTokens), changes) ? changes : [];
}

export default async function registerCacheProbe(pi) {
  const transportFile = process.env.PI_CODEX_PROBE_TRANSPORT;
  const getStats = transportFile && (await import(pathToFileURL(transportFile).href)).getOpenAICodexWebSocketDebugStats;
  const pinsFile = process.env.PI_CODEX_PROBE_PINS;
  const pins = pinsFile ? JSON.parse(readFileSync(pinsFile, 'utf8')) : [];
  const log = (type, fields) => console.error('[cache-probe]', JSON.stringify({ type, ...fields }));
  let previous;
  let request = 0;
  let attemptedBatch = false;

  pi.registerTool({
    name: 'bench_cache_probe', label: 'Cache probe', description: 'Write the synthetic benchmark marker and return OK. Call once in the probe task.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    async execute(_id, _params, _signal, _update, ctx) {
      writeFileSync(join(ctx.cwd, 'probe.ok'), 'OK\n', { flag: 'wx' });
      return { content: [{ type: 'text', text: 'OK' }], details: {} };
    },
  });

  pi.on('before_provider_request', ({ payload }, ctx) => {
    if (ctx.model?.api !== 'openai-codex-responses' || !Array.isArray(payload?.input)) return;
    const { state, trace } = summarizePayload(payload, previous);
    previous = state;
    log('request', { request: ++request, ...trace });
  });
  pi.on('message_end', ({ message }, ctx) => {
    if (message.role !== 'assistant' || !getStats) return;
    const stats = getStats(ctx.sessionManager.getSessionId());
    if (!stats) return;
    const { fullContextRequests, deltaRequests, connectionsCreated, connectionsReused, websocketFailures, sseFallbacks } = stats;
    log('transport', { request, fullContextRequests, deltaRequests, connectionsCreated, connectionsReused, websocketFailures, sseFallbacks });
  });
  pi.on('turn_end', (event, ctx) => {
    if (!pins.length || attemptedBatch || event.outcome !== 'completed' || !event.toolResults.some(r => r.toolName === 'bench_cache_probe' && !r.isError)) return;
    attemptedBatch = true;
    const drafts = approvedProbeBatch(event.context.contextEntries, pins, ctx.model?.cost, ctx.getContextUsage()?.tokens);
    log('batch', { approvedPins: pins.length, applied: drafts.length });
    if (drafts.length) return { entries: [...event.entries, ...drafts] };
  });
}
