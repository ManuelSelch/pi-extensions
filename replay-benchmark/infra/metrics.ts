import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

async function* records(file: string) {
  let pending = "";
  for await (const chunk of createReadStream(file, { encoding: "utf8" })) {
    const lines = (pending + chunk).split("\n");
    pending = lines.pop()!;
    for (const line of lines) if (line.trim()) yield { line, complete: true };
  }
  if (pending.trim()) yield { line: pending, complete: false };
}

export async function readContextEdits(sessions: string): Promise<number | null> {
  try {
    const files = (await readdir(sessions, { withFileTypes: true, recursive: true }))
      .filter(file => file.isFile() && file.name.endsWith(".jsonl"));
    if (!files.length) return null;
    let count = 0;
    for (const file of files) {
      let header = false;
      for await (const { line, complete } of records(join(file.parentPath, file.name))) {
        if (!complete) return null;
        const entry = JSON.parse(line);
        if (!header && entry?.type !== "session") return null;
        header = true;
        if (entry?.type === "context_edit") count++;
      }
      if (!header) return null;
    }
    return count;
  } catch {
    // Missing or incomplete sessions should not make a code submission fail.
    return null;
  }
}

const counters = ["input", "output", "cacheRead", "cacheWrite"] as const;
const isNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

function parseEvent(line: string) {
  try {
    const event = JSON.parse(line);
    return typeof event?.type === "string" ? event : null;
  } catch {
    return null;
  }
}

export const isSettlement = (line: string) => line.includes('"agent_settled"') && parseEvent(line)?.type === "agent_settled";

function accumulate() {
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let observedCost = 0;
  let unknownCost = false;
  let firstPromptTokens: number | null = null;
  let peakPromptTokens: number | null = null;
  let laterAssistantPromptTokens = 0;
  let turns = 0;
  let missingUsage = 0;
  let invalidRecords = 0;
  let started = false;
  let settled = false;
  let finished = false;
  let contextEdits = 0;
  let stopReason: string | null = null;

  function record(event: ReturnType<typeof parseEvent>) {
    if (!event) { invalidRecords++; return; }
    if (event.type === "agent_start") { started = true; settled = false; }
    if (event.type === "agent_settled") { finished = true; settled = event.aborted === false; }
    if (event.type === "entry_appended" && event.entry?.type === "context_edit") contextEdits++;

    const assistant = event.type === "message_end" && event.message?.role === "assistant";
    if (!assistant && !(event.type === "compaction_end" && event.result)) return;
    started = true;
    if (assistant) {
      turns++;
      stopReason = event.message.stopReason ?? null;
    }
    const usage = assistant ? event.message.usage : event.result.usage;
    if (!usage || !counters.every(key => isNumber(usage[key]))) {
      missingUsage++;
      return;
    }
    for (const key of counters) tokens[key] += usage[key];
    const input = usage.input + usage.cacheRead + usage.cacheWrite;
    if (assistant && turns === 1) firstPromptTokens = input;
    if (assistant && turns > 1) laterAssistantPromptTokens += input;
    peakPromptTokens = Math.max(peakPromptTokens ?? 0, input);
    if (!isNumber(usage.cost?.total) || (usage.cost.total === 0 && input + usage.output > 0)) unknownCost = true;
    else observedCost += usage.cost.total;
  }

  function summarize() {
    const complete = settled && stopReason === "stop" && invalidRecords === 0;
    const status = complete ? "completed" : finished ? "failed" : started ? "incomplete" : "not_run";
    const usageComplete = complete && missingUsage === 0;
    return {
      settled, stopReason, invalidRecords, status, contextEdits,
      usage: {
        ...tokens, turns, missingUsage, firstPromptTokens, peakPromptTokens,
        totalPromptTokens: usageComplete && peakPromptTokens !== null ? tokens.input + tokens.cacheRead + tokens.cacheWrite : null,
        averagePromptTokensAfterFirst: usageComplete && turns > 1 ? laterAssistantPromptTokens / (turns - 1) : null,
        complete: usageComplete,
        estimatedCostUsd: usageComplete && turns > 0 && !unknownCost ? observedCost : null,
      },
    };
  }
  return { record, summarize };
}

export async function readMetrics(file: string, prompts: string[] = [], settledTimes: number[] = []) {
  const total = accumulate();
  const phaseMeters = prompts.map(() => accumulate());
  let settlements = 0;
  for await (const { line, complete } of records(file)) {
    const event = complete ? parseEvent(line) : null;
    total.record(event);
    phaseMeters[settlements]?.record(event);
    if (event?.type === "agent_settled") settlements++;
  }
  const phases = phaseMeters.map((meter, index) => {
    const { status, usage, contextEdits } = meter.summarize();
    const end = settledTimes[index];
    const start = index === 0 ? 0 : settledTimes[index - 1];
    return {
      prompt: prompts[index], status,
      elapsedMs: end !== undefined && start !== undefined ? end - start : null,
      usage: status === "not_run" ? null : { ...usage, contextEdits },
    };
  });
  return { ...total.summarize(), phases, settlements };
}
