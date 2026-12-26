import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const reference = "be7922943e4a274b8d6a3b99a7ea88dca407063f";
const host = "plugins/worktrees/src/host/index.ts";
const archive = "      if (sourceSessionPath) await services.archiveSession(sourceSessionPath, true);\n";
const [, , source, destination] = process.argv;
if (!source || !destination) throw new Error("Usage: node prepare.mjs <pi-chat checkout> <new fixture repository>");

const fixture = resolve(destination);
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Replay Fixture", GIT_AUTHOR_EMAIL: "replay@example.invalid",
  GIT_COMMITTER_NAME: "Replay Fixture", GIT_COMMITTER_EMAIL: "replay@example.invalid",
  GIT_AUTHOR_DATE: "2026-12-08T00:00:00Z", GIT_COMMITTER_DATE: "2026-12-08T00:00:00Z",
};
function git(args, input) {
  return execFileSync("git", ["-c", "commit.gpgSign=false", ...args], { cwd: fixture, env, input, encoding: "utf8" });
}

mkdirSync(fixture, { mode: 0o700 });
try {
  git(["init", "--quiet", "--bare", "--object-format=sha1", "--template=", "--initial-branch=main"]);
  git(["fetch", "--quiet", "--no-tags", "--depth=1", "--", resolve(source), reference]);
  git(["read-tree", "FETCH_HEAD"]);
  const original = git(["show", `FETCH_HEAD:${host}`]);
  if (original.split(archive).length !== 2) throw new Error("Expected one source archive call in the reference");
  const blob = git(["hash-object", "-w", "--stdin"], original.replace(archive, "")).trim();
  git(["update-index", "--cacheinfo", `100644,${blob},${host}`]);
  const tree = git(["write-tree"]).trim();
  const start = git(["commit-tree", tree, "-m", "Replay fixture: PIC-9"]).trim();
  git(["update-ref", "refs/heads/main", start]);
  console.log(start);
} catch (error) {
  rmSync(fixture, { recursive: true, force: true });
  throw error;
}
