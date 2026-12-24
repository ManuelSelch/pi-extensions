import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, openSync, closeSync, writeFileSync } from "node:fs";

type Command = readonly [string, ...string[]];

export async function execute(
  command: Command, cwd: string, stdout: string, stderr: string, timeoutSeconds: number,
  observeStdoutLine?: (line: string, elapsedMs: number) => void,
) {
  const start = performance.now();
  const out = openSync(stdout, "wx", 0o600);
  try {
    const err = openSync(stderr, "wx", 0o600);
    try {
      return await new Promise<{ exitCode: number | null; signal: string | null; timedOut: boolean; elapsedMs: number; error?: string }>(resolve => {
        const child = spawn(command[0], command.slice(1), {
          cwd, detached: true, stdio: ["ignore", observeStdoutLine ? "pipe" : out, err],
        });
        let pending = "";
        let timedOut = false;
        let error: string | undefined;
        function killGroup() {
          if (!child.pid) return;
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
          }
        }
        if (observeStdoutLine) child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
          try {
            writeFileSync(out, chunk);
            const elapsedMs = Math.round(performance.now() - start);
            const lines = (pending + chunk).split("\n");
            pending = lines.pop()!;
            for (const line of lines) observeStdoutLine(line, elapsedMs);
          } catch (failure) {
            error = failure instanceof Error ? failure.message : String(failure);
            killGroup();
          }
        });
        const cancel = () => killGroup();
        process.once("SIGINT", cancel);
        process.once("SIGTERM", cancel);
        const timer = setTimeout(() => {
          timedOut = true;
          killGroup();
        }, timeoutSeconds * 1_000);
        child.once("error", err => { error = err.message; });
        child.once("close", (exitCode, signal) => {
          clearTimeout(timer);
          process.off("SIGINT", cancel);
          process.off("SIGTERM", cancel);
          killGroup();
          resolve({ exitCode, signal, timedOut, elapsedMs: Math.round(performance.now() - start), error });
        });
      });
    } finally {
      closeSync(err);
    }
  } finally {
    closeSync(out);
  }
}

export function git(cwd: string, args: string[], extraEnv?: Record<string, string>, stdout?: number) {
  return execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd, env: { ...process.env, ...extraEnv }, encoding: "utf8",
    stdio: ["ignore", stdout ?? "pipe", "pipe"], timeout: 60_000,
  });
}

export function checkout(cwd: string, repository: string, start: string) {
  mkdirSync(cwd);
  git(cwd, ["init", "-q", "--template="]);
  git(cwd, ["fetch", "-q", "--depth=1", "--no-tags", "--", repository, start]);
  git(cwd, ["checkout", "-q", "--detach", start]);
}
