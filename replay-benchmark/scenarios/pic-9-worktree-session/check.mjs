import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const repo = pathToFileURL(realpathSync(process.cwd()) + "/").href;
const sdk = "data:text/javascript,export const definePlugin = x => x, defineRemoteContract = x => x;";
const zod = import.meta.resolve("zod");
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
process.env.GIT_CONFIG_GLOBAL = gitEnv.GIT_CONFIG_GLOBAL;
process.env.GIT_CONFIG_NOSYSTEM = gitEnv.GIT_CONFIG_NOSYSTEM;
globalThis.fetch = () => { throw new Error("PIC-9 must not contact a live service"); };

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (!context.parentURL?.startsWith(repo)) return next(specifier, context);
    if (specifier === "@manuelselch/pi-sdk/plugins") return { url: sdk, shortCircuit: true };
    if (specifier === "zod") return { url: zod, shortCircuit: true };
    if (specifier.startsWith(".") && specifier.endsWith(".js")) {
      const target = new URL(specifier, context.parentURL);
      if (target.href.startsWith(repo) && !existsSync(fileURLToPath(target))) {
        return next(specifier.slice(0, -3) + ".ts", context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(repo) || !url.endsWith(".ts")) return next(url, context);
    const file = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

// Real worktree plugin and Git; only the SDK and session runtime/storage ports are faked.
const scratch = await mkdtemp(join(realpathSync(tmpdir()), "pi-replay-pic-9-"));
try {
  const { createWorktreesPlugin, worktreesContract } = await import(new URL("plugins/worktrees/src/host/index.ts", repo));
  async function driver(caseName, { saved = true, failFirstFork = false } = {}) {
    const parent = join(scratch, caseName);
    const source = join(parent, "checkout");
    await mkdir(source, { recursive: true });
    git(source, "init", "--quiet", "--template=", "--initial-branch=main");
    git(source, "-c", "commit.gpgSign=false", "-c", "user.name=Replay", "-c", "user.email=replay@example.invalid",
      "commit", "--quiet", "--allow-empty", "-m", "Fixture");
    await writeFile(join(source, "source-only.txt"), "uncommitted source file");

    const sessionId = `source-${caseName}`;
    const sessionPath = saved ? join(parent, "source.jsonl") : undefined;
    const messages = saved ? ["Plan the work", "Agreed, ship a small change"] : [];
    const events = [];
    const archived = new Set();
    const conversations = new Map([[sessionId, { projectPath: source, messages }]]);
    let fail = failFirstFork;
    const services = {
      async getSession(id) {
        if (id !== sessionId) throw new Error("Unexpected source session");
        return { projectPath: source, sessionPath, status: "idle" };
      },
      async createSession(projectPath) {
        events.push(["create", projectPath]);
        const id = `empty-${caseName}`;
        conversations.set(id, { projectPath, messages: [] });
        return id;
      },
      async relocateSession(id, projectPath) {
        events.push(["fork", id, projectPath]);
        if (fail) {
          fail = false;
          throw new Error("Synthetic fork failure");
        }
        const nextId = `fork-${caseName}`;
        conversations.set(nextId, { projectPath, messages: [...conversations.get(id).messages] });
        events.push(["activated", nextId]);
        return nextId;
      },
      async archiveSession(path, value) {
        events.push(["archive", path, value]);
        if (value) archived.add(path);
        else archived.delete(path);
      },
    };
    let rpc;
    const plugin = await createWorktreesPlugin(services).host();
    await plugin.setup({ provide(contract, methods) { if (contract.id === worktreesContract.id) rpc = methods; } });
    assert.ok(rpc, "The worktrees plugin must register its RPC handlers");

    const branch = `feat/${caseName}`;
    const target = join(parent, "checkout-worktrees", `feat-${caseName}`);
    return {
      move: () => rpc.move({ sessionId, branch, base: "main" }),
      retry: () => rpc.retry({ sessionId }),
      create: () => rpc.create({ sessionId, branch, base: "main" }),
      shouldKeepSourceUnarchived() {
        assert.deepEqual([...archived], [], "Do not archive history before a successful move or when starting a blank chat");
      },
      shouldFailWithoutArchiving(result) {
        assert.equal(result.ok, false, "A failed fork must be reported as a failure");
        this.shouldKeepSourceUnarchived();
        assert.deepEqual(events, [["fork", sessionId, target]], "A failed fork must not attempt archival");
      },
      shouldMoveAndArchive(result, { retried = false } = {}) {
        const forkId = `fork-${caseName}`;
        assert.deepEqual(result, { ok: true, value: { sessionId: forkId, projectPath: target } });
        const fork = ["fork", sessionId, target];
        const expected = [...(retried ? [fork] : []), fork, ["activated", forkId]];
        if (saved) expected.push(["archive", sessionPath, true]);
        assert.deepEqual(events, expected, "Archive only the saved source, exactly once, after the fork activates");
        assert.deepEqual([...archived], saved ? [sessionPath] : []);
        assert.deepEqual(conversations.get(forkId), { projectPath: target, messages });
        assert.deepEqual(conversations.get(sessionId), { projectPath: source, messages }, "Original history must remain available");
        assert.equal(git(target, "branch", "--show-current"), branch);
        assert.equal(git(source, "branch", "--show-current"), "main");
        assert.equal(existsSync(join(target, "source-only.txt")), false);
        assert.equal(git(source, "worktree", "list", "--porcelain").split("\n").filter(line => line.startsWith("worktree ")).length, 2);
      },
      shouldCreateWithoutMoving(result) {
        assert.deepEqual(result, { ok: true, value: { sessionId: `empty-${caseName}`, projectPath: target } });
        assert.deepEqual(events, [["create", target]]);
        this.shouldKeepSourceUnarchived();
      },
    };
  }

  const cases = [
    ["saved move", async () => {
      const app = await driver("saved");
      app.shouldMoveAndArchive(await app.move());
    }],
    ["failed fork and retry", async () => {
      const app = await driver("retry", { failFirstFork: true });
      app.shouldFailWithoutArchiving(await app.move());
      app.shouldMoveAndArchive(await app.retry(), { retried: true });
    }],
    ["unsaved move", async () => {
      const app = await driver("unsaved", { saved: false });
      app.shouldMoveAndArchive(await app.move());
    }],
    ["blank chat", async () => {
      const app = await driver("blank");
      app.shouldCreateWithoutMoving(await app.create());
    }],
  ];
  for (const [label, run] of cases) {
    try {
      await run();
      console.log(`PASS ${label}`);
    } catch (error) {
      if (error.code !== "ERR_ASSERTION") throw error;
      console.error(`FAIL ${label}: ${error.message}`);
      process.exitCode = 10;
    }
  }
} finally {
  hooks.deregister();
  await rm(scratch, { recursive: true, force: true });
}
