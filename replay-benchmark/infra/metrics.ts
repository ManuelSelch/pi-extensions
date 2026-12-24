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

export async function readMetrics(file: string) {
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let estimatedCostUsd = 0;
  let unknownCost = false;
  let peakPromptTokens: number | null = null;
  let turns = 0;
  let missingUsage = 0;
  let invalidRecords = 0;
  let settled = false;
  let stopReason: string | null = null;

  function record(line: string) {
    if (!line.trim()) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      invalidRecords++;
      return;
    }
    if (!event || typeof event.type !== "string") {
      invalidRecords++;
      return;
    }
    if (event.type === "agent_start") settled = false;
    if (event.type === "agent_settled") settled = event.aborted === false;

    const assistant = event.type === "message_end" && event.message?.role === "assistant";
    if (!assistant && !(event.type === "compaction_end" && event.result)) return;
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
    peakPromptTokens = Math.max(peakPromptTokens ?? 0, input);
    if (!isNumber(usage.cost?.total) || (usage.cost.total === 0 && input + usage.output > 0)) unknownCost = true;
    else estimatedCostUsd += usage.cost.total;
  }

  for await (const { line, complete } of records(file)) {
    if (complete) record(line);
    else invalidRecords++; // Pi records are LF-terminated.
  }

  const complete = settled && stopReason === "stop" && invalidRecords === 0;
  return {
    settled, stopReason, invalidRecords,
    usage: {
      ...tokens, turns, missingUsage, peakPromptTokens,
      complete: complete && missingUsage === 0,
      estimatedCostUsd: complete && turns > 0 && missingUsage === 0 && !unknownCost ? estimatedCostUsd : null,
    },
  };
}
