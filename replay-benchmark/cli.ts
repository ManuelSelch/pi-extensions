import { grade, replay } from "./app/replay.ts";
import { runSuite } from "./app/suite.ts";

const args = process.argv.slice(2);
const usage = `Usage: node replay-benchmark/cli.ts <scenario.json> <profile.json> <results-directory>
       node replay-benchmark/cli.ts grade <scenario.json> <results-directory> [submission.patch]
       node replay-benchmark/cli.ts suite <suite.json> <results-directory> [--plan]`;
const gradeOnly = args[0] === "grade";
const suite = args[0] === "suite";

if (args.length === 1 && args[0] === "--help") {
  console.log(usage);
} else if (args.length !== 3 && !(args.length === 4 && (gradeOnly || (suite && args[3] === "--plan")))) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    if (suite) {
      const report = await runSuite(args[1], args[2], args[3] === "--plan");
      console.log(JSON.stringify(report));
      process.exitCode = !("status" in report) ? 0 : report.status === "error" ? 2
        : report.status === "complete" && report.rows.every(row => row.attempts.every(attempt => attempt.outcome === "passed")) ? 0 : 1;
    } else {
      const result = gradeOnly ? await grade(args[1], args[2], args[3]) : await replay(args[0], args[1], args[2]);
      console.log(JSON.stringify(result));
      process.exitCode = result.outcome === "passed" ? 0 : result.outcome === "runner_error" ? 2 : 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
