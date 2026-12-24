import { statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHistoryServer } from "./server.ts";

const [folder, portArg = "5185", ...extra] = process.argv.slice(2);
const port = Number(portArg);
const assets = fileURLToPath(new URL("./web/dist/", import.meta.url));

if (!folder || extra.length || !Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error("Usage: node replay-benchmark/history/cli.ts <results-directory> [port]");
  process.exitCode = 2;
} else if (!statSync(resolve(assets, "index.html"), { throwIfNoEntry: false })?.isFile()) {
  console.error("Build the dashboard first: npm --prefix replay-benchmark/history/web run build");
  process.exitCode = 2;
} else {
  const server = createHistoryServer({ assets, results: resolve(folder) });
  server.on("error", error => { console.error(error.message); process.exitCode = 2; });
  server.listen(port, "127.0.0.1", () => console.log(`Replay history: http://127.0.0.1:${port}/`));
}
