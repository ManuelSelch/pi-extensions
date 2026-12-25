import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { reportSchema, type History } from "../domain/run.ts";

export async function readHistory(root: string): Promise<History> {
  const runs: History["runs"] = [];
  let skipped = 0;
  // A run directory exists before its final report is written.
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const file = join(root, dir.name, "result.json");
    try {
      if (!(await lstat(file)).isFile()) continue;
      const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 512_000) {
          skipped++;
          continue;
        }
        const { agent, usage, ...report } = reportSchema.parse(JSON.parse(await handle.readFile("utf8")));
        let totalPromptTokens = usage?.totalPromptTokens;
        if (totalPromptTokens === undefined && usage?.complete === true
          && usage.input != null && usage.cacheRead != null && usage.cacheWrite != null) {
          totalPromptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
        }
        runs.push({
          ...report, id: dir.name, elapsedMs: agent?.elapsedMs ?? null,
          estimatedCostUsd: usage?.estimatedCostUsd ?? null, peakPromptTokens: usage?.peakPromptTokens ?? null,
          totalPromptTokens: usage?.complete === false ? null : totalPromptTokens ?? null,
          averagePromptTokensAfterFirst: usage?.complete === false ? null : usage?.averagePromptTokensAfterFirst ?? null,
          turns: usage?.turns ?? null, input: usage?.input ?? null,
          cacheRead: usage?.cacheRead ?? null, cacheWrite: usage?.cacheWrite ?? null,
          contextEdits: usage?.contextEdits ?? null, usageComplete: usage?.complete ?? null,
        });
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") skipped++;
    }
  }
  runs.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.id.localeCompare(b.id));
  return { runs, skipped };
}
