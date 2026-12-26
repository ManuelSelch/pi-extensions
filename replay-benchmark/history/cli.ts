import { statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHistoryServer } from "./server.ts";

const [folder, portArg = "5185", catalog, suite, ...extra] = process.argv.slice(2);
const port = Number(portArg);
const assets = fileURLToPath(new URL("./web/dist/", import.meta.url));

if (!folder || extra.length || !Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error("Usage: node replay-benchmark/history/cli.ts <results-directory> [port] [catalog.json] [suite.json]");
  process.exitCode = 2;
} else if (!statSync(resolve(assets, "index.html"), { throwIfNoEntry: false })?.isFile()) {
  console.error("Build the dashboard first: npm --prefix replay-benchmark/history/web run build");
  process.exitCode = 2;
} else {
  const server = createHistoryServer({
    assets, results: resolve(folder), catalog: catalog && resolve(catalog), suite: suite && resolve(suite),
    piChat: { host: process.env.PI_CHAT_HOST, port: process.env.PI_CHAT_PORT },
  });
  server.on("error", error => { console.error(error.message); process.exitCode = 2; });
  let stopping = false;
  function stop() {
    if (stopping) return;
    stopping = true;
    server.close();
    void server.stopRuns();
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  server.listen(port, "127.0.0.1", () => console.log(`Pi Bench: http://127.0.0.1:${port}/`));
}
