import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const fixture = fileURLToPath(new URL(".", import.meta.url));
const sources = [
  "Components/Report/UI/ReportsView.swift",
  "Components/Report/Domain/ReportFeature.swift",
  "Components/Report/Domain/ReportChartData.swift",
  "Components/Report/Core/ReportType.swift",
  "Common/Sources/Core/Helper/DateExtension.swift",
  ...["KimaiTableProtocol", "KimaiTimesheet", "KimaiProject", "KimaiCustomer", "KimaiActivity", "KimaiTeam"]
    .map(name => `Modules/Kimai/Sources/Core/${name}.swift`),
];
// These package imports are resolved by the listed sources and Host.swift when
// building one local module. All submitted report and model bodies stay intact.
const localImport = /^(?:import (?:Redux|OfflineSyncCore|MyChart|CommonCore|CommonUI|KimaiCore|KimaiUI))[\t ]*$/gm;
const env = { ...process.env, TZ: "UTC", LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" };

class SubmissionError extends Error {}

function command(program, args, cwd) {
  const child = spawnSync(program, args, { cwd, env, encoding: "utf8", maxBuffer: 2_000_000 });
  if (child.error) throw child.error;
  return child;
}

async function compileSources(root, work) {
  return Promise.all(sources.map(async path => {
    const source = await realpath(join(root, path)).catch(error => {
      if (error.code === "ENOENT") throw new SubmissionError(`Missing report source: ${path}`);
      throw error;
    });
    const fromRoot = relative(root, source);
    if (fromRoot === ".." || fromRoot.startsWith("../") || isAbsolute(fromRoot)) throw new SubmissionError(`Report source leaves the checkout: ${path}`);
    const target = join(work, basename(path));
    await writeFile(target, (await readFile(source, "utf8")).replace(localImport, ""));
    return target;
  }));
}

async function grade(work) {
  if (process.platform !== "darwin") throw new Error("TIME-5 requires macOS and the Xcode Swift toolchain");
  const root = await realpath(process.argv[2] ?? process.cwd());
  const swift = command("xcrun", ["--find", "swiftc"], work);
  const sdk = command("xcrun", ["--sdk", "macosx", "--show-sdk-path"], work);
  if (swift.status !== 0 || sdk.status !== 0 || !swift.stdout.trim() || !sdk.stdout.trim()) {
    throw new Error(`Could not locate the Xcode compiler and macOS SDK: ${swift.stderr || sdk.stderr}`);
  }
  const files = await compileSources(root, work);
  const binary = join(work, "time-5");
  const args = ["-sdk", sdk.stdout.trim(), "-module-cache-path", join(work, "modules"), "-o", binary,
    join(fixture, "Host.swift"), join(fixture, "Assertions.swift"), ...files];
  let build = command(swift.stdout.trim(), args, work);
  // The starting tree lacks the customer/team inputs. Exercise its working legacy
  // report rather than treating a missing Swift member as the negative control.
  if (build.status !== 0 && /has no member '(filtersSelected|selectedCustomer|selectedTeam)'/.test(build.stderr)) {
    const legacy = command(swift.stdout.trim(), ["-D", "TIME5_LEGACY_FILTERS", ...args], work);
    if (legacy.status === 0) build = legacy;
  }
  if (build.signal) throw new Error(`Swift compiler stopped with ${build.signal}`);
  if (build.status !== 0) throw new SubmissionError(`Report does not compile in the grader:\n${build.stderr}`);
  const checked = command(binary, [], work);
  process.stdout.write(checked.stdout);
  process.stderr.write(checked.stderr);
  if (checked.signal) throw new SubmissionError(`The report crashed (${checked.signal})`);
  return checked.status;
}

const work = await mkdtemp(join(tmpdir(), "pi-replay-time-5-"));
try {
  process.exitCode = await grade(work);
} catch (error) {
  console.error(error.message);
  process.exitCode = error instanceof SubmissionError ? 10 : 2;
} finally {
  await rm(work, { recursive: true, force: true });
}
