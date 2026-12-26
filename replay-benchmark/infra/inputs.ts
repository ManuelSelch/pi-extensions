import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { delimiter, dirname, isAbsolute, resolve, sep } from "node:path";
import { profileSchema, scenarioSchema, type Profile, type Scenario } from "../domain/config.ts";

const json = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

export function executable(program: string): string | undefined {
  if (program.includes(sep) && !isAbsolute(program)) throw new Error("Use an absolute executable path or an executable on PATH");
  const paths = isAbsolute(program) ? [program] : (process.env.PATH ?? "").split(delimiter).filter(Boolean).map(dir => resolve(dir, program));
  for (const path of paths) {
    try {
      accessSync(path, constants.X_OK);
      if (statSync(path).isFile()) return path;
    } catch { /* try the next PATH entry */ }
  }
  return undefined;
}

function command([program, ...args]: Profile["command"], placeholder: string, dir: string): Profile["command"] {
  const expand = (arg: string) => arg.replaceAll(placeholder, () => dir);
  const expanded = expand(program);
  return [executable(expanded) ?? expanded, ...args.map(expand)];
}

export function loadScenario(file: string): Scenario {
  const dir = dirname(resolve(file));
  const source = scenarioSchema.parse(json(file));
  const path = (part: string) => resolve(dir, part);
  const repository = typeof source.repository === "string" ? path(source.repository) : repositoryFromEnv(source.repository.env);
  return {
    ...source, repository, prompt: path(source.prompt),
    followUps: source.followUps?.map(path), seedSession: source.seedSession ? path(source.seedSession) : undefined,
    checks: source.checks.map(check => ({ ...check, command: command(check.command, "{fixtureDir}", dir) })),
  };
}

function repositoryFromEnv(name: string) {
  const path = process.env[name];
  if (!path || !isAbsolute(path)) throw new Error(`Set ${name} to the absolute path of the scenario repository`);
  return path;
}

export function loadProfile(file: string): Profile {
  const source = profileSchema.parse(json(file));
  return { ...source, command: command(source.command, "{profileDir}", dirname(resolve(file))) };
}