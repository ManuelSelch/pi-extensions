import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { comparisonIdSchema, keySchema } from "../domain/comparison.ts";
import { reportSchema, type History } from "../domain/run.ts";

const namedProfile = z.object({ public: z.object({ id: keySchema, name: z.string().min(1).max(300) }) });
const runNamesSchema = z.object({
  snapshot: z.object({
    scenario: z.object({ public: z.object({ id: keySchema }) }),
    baseline: namedProfile,
    candidate: namedProfile,
  }),
  attempts: z.array(z.object({ runId: z.string().optional(), role: z.enum(["baseline", "candidate"]) })).max(10),
});

async function addSavedProfileNames(root: string, runs: History["runs"]) {
  const folder = join(root, ".replay-comparisons");
  const files = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const byId = new Map(runs.map(run => [run.id, run]));
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith(".json") || !comparisonIdSchema.safeParse(file.name.slice(0, -5)).success) continue;
    try {
      const handle = await open(join(folder, file.name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 2_000_000) continue;
        const { attempts, snapshot } = runNamesSchema.parse(JSON.parse(await handle.readFile("utf8")));
        for (const { runId, role } of attempts) {
          const run = runId && byId.get(runId);
          const profile = snapshot[role].public;
          if (run && run.scenario === snapshot.scenario.public.id && run.profile === profile.id) run.profileName = profile.name;
        }
      } finally {
        await handle.close();
      }
    } catch { /* An unreadable comparison must not hide an otherwise readable attempt. */ }
  }
}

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
          ...report, id: dir.name, profileName: null, elapsedMs: agent?.elapsedMs ?? null,
          estimatedCostUsd: usage?.estimatedCostUsd ?? null, peakPromptTokens: usage?.peakPromptTokens ?? null,
          totalPromptTokens: usage?.complete === false ? null : totalPromptTokens ?? null,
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
  if (runs.length) await addSavedProfileNames(root, runs);
  runs.sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || a.id.localeCompare(b.id));
  return { runs, skipped };
}
