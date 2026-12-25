import { createHash } from "node:crypto";
import { createReadStream, constants } from "node:fs";
import { access, readFile, readdir, realpath, stat } from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { z } from "zod";
import { profileSchema, scenarioSchema, type Profile, type Scenario } from "../../domain/config.ts";
import type { PublicProfile, PublicScenario } from "../domain/comparison.ts";

const catalogName = ".replay-comparison-catalog.json";
const text = z.string().trim().min(1).max(300);
const fileEntry = z.object({ file: z.string().min(1), name: text, dependencies: z.array(z.string().min(1)).max(30) });
const entries = z.strictObject({
  scenarios: z.array(fileEntry.extend({ condition: text, use: text, checks: text, limits: text })).max(20),
  profiles: z.array(fileEntry.extend({
    settings: z.record(text, text), env: z.strictObject({ PI_PALIMPSEST_EXPERIMENT: z.enum(["baseline", "observe", "candidate"]).optional() }),
  })).max(20),
});

export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

type Input = { path: string; version: string };
export type SavedScenario = { public: PublicScenario; config: Scenario; inputs: Input[] };
export type SavedProfile = { public: PublicProfile; config: Profile; env: NodeJS.ProcessEnv; inputs: Input[] };
export type ResolvedCatalog = { scenarios: SavedScenario[]; profiles: SavedProfile[]; runner: Input[] };

export async function version(path: string, ancestors: readonly string[] = []): Promise<string> {
  const target = await realpath(path);
  const info = await stat(target);
  if (info.isFile()) {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(target)) hash.update(chunk);
    return digest([target, hash.digest("hex"), info.mode & 0o777]);
  }
  if (!info.isDirectory() || ancestors.includes(target)) throw new Error("Unsupported replay dependency");
  const children = await readdir(target);
  return digest([target, await Promise.all(children.sort().map(async name => [name, await version(join(target, name), [...ancestors, target])]))]);
}

async function executable(program: string) {
  if (program.includes(sep) && !isAbsolute(program)) throw new Error("Use an absolute executable path or an executable on PATH");
  const paths = isAbsolute(program) ? [program] : (process.env.PATH ?? "").split(delimiter).filter(Boolean).map(dir => resolve(dir, program));
  for (const path of paths) {
    try {
      await access(path, constants.X_OK);
      if ((await stat(path)).isFile()) return path;
    } catch { /* try the next PATH entry */ }
  }
  throw new Error("A saved executable is unavailable");
}

export async function readCatalog(root: string): Promise<ResolvedCatalog> {
  let source: string;
  try {
    source = await readFile(join(root, catalogName), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { scenarios: [], profiles: [], runner: [] };
    throw error;
  }
  const catalog = entries.parse(JSON.parse(source));
  const pending = new Map<string, Promise<string>>();
  const inputs = (paths: string[]) => Promise.all([...new Set(paths)].sort().map(async path => {
    if (!pending.has(path)) pending.set(path, version(path));
    return { path, version: await pending.get(path)! };
  }));
  const runner = await inputs(["../../app/replay.ts", "../../infra/process.ts", "../../infra/metrics.ts", "../../domain/config.ts", "../app/comparisons.ts"]
    .map(path => resolve(import.meta.dirname, path)));
  const scenarios = await Promise.all(catalog.scenarios.map(async ({ file, dependencies, ...metadata }): Promise<SavedScenario> => {
    const path = resolve(root, file);
    const dir = dirname(path);
    const source = scenarioSchema.parse(JSON.parse(await readFile(path, "utf8")));
    const expand = (arg: string) => arg.replaceAll("{fixtureDir}", () => dir);
    const checks = await Promise.all(source.checks.map(async ({ command: [program, ...args], ...check }) => ({
      ...check, command: [await executable(expand(program)), ...args.map(expand)] as Scenario["checks"][number]["command"],
    })));
    const config: Scenario = {
      ...source, repository: resolve(dir, source.repository), prompt: resolve(dir, source.prompt),
      followUps: source.followUps?.map(part => resolve(dir, part)),
      seedSession: source.seedSession ? resolve(dir, source.seedSession) : undefined, checks,
    };
    if (!(await stat(config.repository)).isDirectory()) throw new Error("A saved repository is unavailable");
    const dependenciesUsed = await inputs([
      config.prompt, ...(config.followUps ?? []), ...(config.seedSession ? [config.seedSession] : []),
      ...checks.flatMap(check => [check.command[0], ...check.command.slice(1).filter(isAbsolute)]),
      ...dependencies.map(part => resolve(dir, part)),
    ]);
    return { config, inputs: dependenciesUsed,
      public: { ...metadata, id: source.id, revision: digest([metadata, config, dependenciesUsed, runner]) } };
  }));
  const profiles = await Promise.all(catalog.profiles.map(async ({ file, dependencies, env, ...metadata }): Promise<SavedProfile> => {
    const path = resolve(root, file);
    const dir = dirname(path);
    const source = profileSchema.parse(JSON.parse(await readFile(path, "utf8")));
    const [program, ...args] = source.command.map(arg => arg.replaceAll("{profileDir}", () => dir));
    const command: Profile["command"] = [await executable(program), ...args];
    const config = { ...source, command };
    const managedVersion = resolve(dirname(await realpath(command[0])), "../install/current-version");
    const managed = await stat(managedVersion).then(info => info.isFile(), () => false);
    const dependenciesUsed = await inputs([
      command[0], ...(managed ? [managedVersion] : []), ...args.filter(isAbsolute), ...dependencies.map(part => resolve(dir, part)),
    ]);
    const settings = { ...metadata.settings };
    const displayed = new Set<number>();
    for (const [flag, label] of [["--provider", "Provider"], ["--model", "Model"], ["--thinking", "Thinking"]] as const) {
      const i = args.lastIndexOf(flag);
      if (i < 0) continue;
      const value = args[i + 1];
      if (!/^[\w.:-]{1,60}$/.test(value ?? "")) continue;
      settings[label] = value;
      displayed.add(i);
      displayed.add(i + 1);
    }
    const extensions = args.flatMap((arg, i) => ["-e", "--extension"].includes(arg) && args[i + 1] ? [i] : []);
    if (extensions.length || "Extension" in settings) {
      const extensionPaths = extensions.map(i => args[i + 1]);
      settings.Extension = extensions.length ? (settings.Extension && settings.Extension !== "Off" ? settings.Extension : "Enabled") : "Off";
      if (extensionPaths.length) settings["Extension revision"] = digest(dependenciesUsed.filter(input => extensionPaths.includes(input.path))).slice(0, 8);
      for (const i of extensions) { displayed.add(i); displayed.add(i + 1); }
    }
    if (env.PI_PALIMPSEST_EXPERIMENT && "Context policy" in settings) {
      settings["Context policy"] = {
        baseline: "No pruning", candidate: "Prune eligible history", observe: "Observe only",
      }[env.PI_PALIMPSEST_EXPERIMENT];
    }
    // Show that inputs differ without sending private paths, flags or environment values.
    const otherInputs = digest([
      dependenciesUsed.filter(input => input.path === command[0] || input.path === managedVersion),
      args.filter((_, i) => !displayed.has(i)),
    ]);
    return { config, env, inputs: dependenciesUsed,
      public: { ...metadata, settings, id: source.id, otherInputs, revision: digest([metadata, settings, config, env, dependenciesUsed]) } };
  }));
  for (const records of [scenarios, profiles]) {
    if (new Set(records.map(item => item.public.id)).size !== records.length) throw new Error("Duplicate saved replay ID");
  }
  return { scenarios, profiles, runner };
}
