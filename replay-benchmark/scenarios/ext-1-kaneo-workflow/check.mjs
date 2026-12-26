import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

// Node resolves imported modules to canonical paths before the load hook sees them.
const repo = realpathSync(process.argv[2] ?? process.cwd());
const scratch = await mkdtemp(join(tmpdir(), "pi-replay-ext-1-"));
try {
  const agentDir = join(scratch, "agent");
  const cwd = join(scratch, "project");
  const prompt = "workflow/prompts/kaneo.md";
  await mkdir(join(agentDir, "workflow", "prompts"), { recursive: true });
  await mkdir(cwd);
  try {
    await copyFile(join(repo, "workflow", "assets", "prompts", "kaneo.md"), join(agentDir, prompt));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    assert.fail("Submission does not ship workflow/assets/prompts/kaneo.md");
  }

  const config = {
    steps: {
      mock: { enabled: false },
      plan: { enabled: false },
      design: { enabled: false },
      scenario: { enabled: false },
      commit: { enabled: false },
      kaneo: { enabled: false, prompt, skills: [] },
    },
  };
  await writeFile(join(agentDir, "workflow.json"), JSON.stringify(config));

  // Import submitted runtime code, not tests from the submission. Stub only Pi's
  // SDK boundary; the submitted workflow controls how and when guidance appears.
  const source = `export const getAgentDir = () => ${JSON.stringify(agentDir)};`;
  const stub = `data:text/javascript,${encodeURIComponent(source)}`;
  const workflowUrl = pathToFileURL(join(repo, "workflow") + "/").href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-coding-agent") return { url: stub, shortCircuit: true };
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.startsWith(workflowUrl) || !url.endsWith(".ts")) return next(url, context);
      const file = fileURLToPath(url);
      const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    },
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("EXT-1 grading must not call a live service"); };
  try {
    const { default: workflow } = await import(pathToFileURL(join(repo, "workflow", "index.ts")).href);
    const events = new Map();
    const commands = new Map();
    let active;
    workflow({
      on: (name, handler) => events.set(name, handler),
      registerCommand: (name, definition) => commands.set(name, definition),
      sendMessage: message => active.branch.push({ ...message, type: "custom_message" }),
    });

    function session() {
      const branch = [];
      const notices = [];
      const choices = [];
      const ctx = {
        cwd, hasUI: true, isProjectTrusted: () => true,
        sessionManager: { getBranch: () => branch },
        ui: {
          notify(text, type) { if (type === "error") notices.push(text); },
          async select(_title, options) {
            const next = choices.shift();
            assert.ok(next, "Unexpected prompt from the workflow");
            const selected = options.find(option => option === next || option.endsWith(` ${next}`));
            assert.ok(selected, `Missing workflow option: ${next}`);
            return selected;
          },
        },
      };
      return { ctx, branch, choices, notices };
    }

    async function visibleGuidance(current) {
      const before = events.get("before_agent_start");
      assert.equal(typeof before, "function", "Workflow did not register a prompt hook");
      const sections = { unrelated: "Preserved system instructions" };
      active = current;
      await before({ systemPromptOptions: { sections } }, current.ctx);
      assert.deepEqual(current.notices, []);
      assert.equal(sections.unrelated, "Preserved system instructions");
      return [sections.workflow, ...current.branch.map(message => message.content)].filter(Boolean).join("\n");
    }

    const enabled = session();
    const disabled = session();
    assert.doesNotMatch(await visibleGuidance(enabled), /\bkaneo\b/i, "The workflow should be off before opt-in");

    const toggle = commands.get("workflow")?.handler;
    assert.equal(typeof toggle, "function", "Workflow did not register its selection command");
    active = enabled;
    enabled.choices.push("kaneo", "Save");
    await toggle("session", enabled.ctx);
    assert.deepEqual(enabled.choices, [], "The workflow did not complete session selection");
    const guidance = await visibleGuidance(enabled);
    const requirements = [
      [/\bkaneo\b/i, "name the Kaneo integration"],
      [/(?:assigned|explicit|don['’]t infer|do not infer|do not invent|do not assume|clarify)/i, "tie work to an explicitly assigned or confirmed task"],
      [/\b(status|column)\b/i, "guide task status updates"],
      [/\bverif\w*/i, "record verification"],
      [/\bapprov\w*/i, "respect approval gates"],
      [/\b(unrelated|separate)\b/i, "distinguish unrelated discoveries"],
      [/(?:\bpropos\w*|\bask\b.{0,30}\b(before|permission|approval)\b)/i, "propose unrelated work rather than silently filing it"],
    ];
    for (const [pattern, reason] of requirements) assert.match(guidance, pattern, `Enabled guidance should ${reason}`);
    assert.doesNotMatch(await visibleGuidance(disabled), /\bkaneo\b/i, "Session opt-in must not change another session");
    console.log("EXT-1 passed: guidance is opt-in, covers task maintenance and discovery, and stays session-local.");
  } finally {
    globalThis.fetch = originalFetch;
    hooks.deregister();
  }
} catch (error) {
  if (error?.code !== "ERR_ASSERTION") throw error;
  console.error(error.message);
  process.exitCode = 10;
} finally {
  await rm(scratch, { recursive: true, force: true });
}
