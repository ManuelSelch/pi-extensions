import { replay } from "./app/replay.ts";

const args = process.argv.slice(2);
const usage = "Usage: node replay-benchmark/cli.ts <scenario.json> <profile.json> <results-directory>";

if (args.length === 1 && args[0] === "--help") {
  console.log(usage);
} else if (args.length !== 3) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const result = await replay(args[0], args[1], args[2]);
    console.log(JSON.stringify(result));
    process.exitCode = result.outcome === "passed" ? 0 : result.outcome === "runner_error" ? 2 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
