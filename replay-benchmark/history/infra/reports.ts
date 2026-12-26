import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { reportSchema, type History, type Run } from "../domain/run.ts";

export async function readRun(root: string, id: string): Promise<Run | undefined> {
  if (!id || id === "." || id === ".." || basename(id) !== id) return;
  const directory = join(root, id);
  try {
    if (!(await lstat(directory)).isDirectory()) return;
    const file = join(directory, "result.json");
    if (!(await lstat(file)).isFile()) return;
    const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > 512_000) throw new Error("Unreadable replay report");
      const { agent, usage, ...report } = reportSchema.parse(JSON.parse(await handle.readFile("utf8")));
      let totalPromptTokens = usage?.totalPromptTokens;
      if (totalPromptTokens === undefined && usage?.complete === true
        && usage.input != null && usage.cacheRead != null && usage.cacheWrite != null) {
        totalPromptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
      }
      return {
        ...report, id, elapsedMs: agent?.elapsedMs ?? null,
        estimatedCostUsd: usage?.estimatedCostUsd ?? null, peakPromptTokens: usage?.peakPromptTokens ?? null,
        totalPromptTokens: usage?.complete === false ? null : totalPromptTokens ?? null,
        turns: usage?.turns ?? null, input: usage?.input ?? null,
        cacheRead: usage?.cacheRead ?? null, cacheWrite: usage?.cacheWrite ?? null,
        contextEdits: usage?.contextEdits ?? null, usageComplete: usage?.complete ?? null,
      };
    } finally { await handle.close(); }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function readHistory(root: string): Promise<History> {
  const runs: History["runs"] = [];
  let skipped = 0;
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    try {
      const run = await readRun(root, dir.name);
      if (run) runs.push(run);
    } catch { skipped++; }
  }
  runs.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.id.localeCompare(b.id));
  return { runs, skipped };
}
