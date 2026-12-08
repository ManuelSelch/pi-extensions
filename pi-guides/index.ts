import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { GuidesController } from "./app/controller.ts";
import { parseCommand } from "./domain/config.ts";
import { guideProtocol, guideTransition } from "./domain/protocol.ts";
import { GuidesStore } from "./infra/store.ts";
import { selectGuides } from "./ui/containers/selection.ts";

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export default function guidesExtension(pi: ExtensionAPI): void {
 const controller = new GuidesController(new GuidesStore(getAgentDir()));
 const sessionOverrides = (ctx: { sessionManager?: { getBranch(): unknown[] } }): Record<string, boolean> => {
  const overrides: Record<string, boolean> = {};
  for (const item of ctx.sessionManager?.getBranch() ?? []) {
   const entry = item as { type?: string; customType?: string; details?: { changes?: Record<string, boolean | null> } };
   if (entry.type !== "custom_message" || entry.customType !== "guides-session") continue;
   for (const [step, value] of Object.entries(entry.details?.changes ?? {})) {
    if (value === null) delete overrides[step];
    else if (typeof value === "boolean") overrides[step] = value;
   }
  }
  return overrides;
 };
 pi.on("resources_discover", async (_event, ctx) => {
  try { return { skillPaths: await controller.discover(ctx.cwd, ctx.isProjectTrusted()) }; }
  catch (error) { ctx.ui.notify(`Guides unavailable: ${errorText(error)}`, "error"); return { skillPaths: [] }; }
 });
 pi.on("before_agent_start", async (event, ctx) => {
  // Repository dev types predate sections; the supported Pi runtime supplies it.
  const options = event.systemPromptOptions as typeof event.systemPromptOptions & { sections?: Record<string, string> };
  if (!options.sections) {
   ctx.ui.notify("pi-guides requires a Pi runtime with structured system prompt sections.", "error");
   return;
  }
  try {
   const prompt = await controller.prompt(ctx.cwd, ctx.isProjectTrusted());
   options.sections.guides = `${guideProtocol}${prompt ? `\n\n${prompt}` : ""}`;
  } catch (error) {
   const diagnostic = `Guides unavailable: ${errorText(error)}`;
   options.sections.guides = diagnostic;
   ctx.ui.notify(diagnostic, "error");
  }
 });
 pi.registerCommand("guides", {
  description: "Select enabled guides (project, global, session, status, preview)",
  getArgumentCompletions: prefix => ["project", "global", "session", "status", "preview"].filter(s => s.startsWith(prefix)).map(value => ({ value, label: value })),
  handler: async (args, ctx) => {
   try {
    const command = parseCommand(args);
    if (command === "status") { ctx.ui.notify(await controller.status(ctx.cwd, ctx.isProjectTrusted(), sessionOverrides(ctx)), "info"); return; }
    if (command === "preview") { ctx.ui.notify(await controller.prompt(ctx.cwd, ctx.isProjectTrusted(), sessionOverrides(ctx)) || "(No enabled guide instructions)", "info"); return; }
    if (!ctx.hasUI) { ctx.ui.notify("Guides editing requires an interactive selection dialog.", "error"); return; }
    // During streaming Pi queues custom messages; wait before reconstructing branch state.
    if (command === "session") await ctx.waitForIdle();
    const editing = command === "session"
     ? await controller.openSession(ctx.cwd, ctx.isProjectTrusted(), sessionOverrides(ctx))
     : await controller.open(ctx.cwd, ctx.isProjectTrusted(), command);
    if (await selectGuides(ctx.ui, editing)) {
     if (command === "session") {
      if (editing.snapshot.writable && !ctx.isProjectTrusted()) throw new Error("Project trust changed; reopen guides selection.");
      const changes = editing.draft.patch();
      if (!Object.keys(changes).length) { ctx.ui.notify("No guides changes.", "info"); return; }
      const values = editing.draft.values();
      const messages: string[] = [];
      for (const step of Object.keys(changes)) {
       const prompt = values[step] ? await controller.sessionInstructions(editing.snapshot.resolved, step) : "";
       messages.push(guideTransition(step, values[step], prompt, changes[step] === null));
      }
      await ctx.waitForIdle();
      if (editing.snapshot.writable && !ctx.isProjectTrusted()) throw new Error("Project trust changed; reopen guides selection.");
      pi.sendMessage({ customType: "guides-session", content: messages.join("\n\n"), display: false, details: { changes } }, { triggerTurn: false });
      ctx.ui.notify("Session guides updated.", "info");
      return;
     }
     if (command === "project" && !ctx.isProjectTrusted()) throw new Error("Project guides editing requires project trust.");
     ctx.ui.notify(await controller.save(editing), "info");
    }
   } catch (error) { ctx.ui.notify(errorText(error), "error"); }
  },
 });
}
