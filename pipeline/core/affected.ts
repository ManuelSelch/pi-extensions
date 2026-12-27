import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Config } from "./pipeline.ts";

const exec = promisify(execFile);

export function suitePaths(name: string, value: unknown): string[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || !value.length || value.some(path => typeof path !== "string"
		|| /[\\*?\[\]\x00-\x1f\x7f]/.test(path) || /^[a-z]:/i.test(path)
		|| path.split("/").some(part => !part || part === "." || part === ".."))) {
		throw new Error(`${name}: paths must be a nonempty list of literal project-relative files or directories`);
	}
	return [...value];
}

export async function affectedComparison(root: string, base: string, signal?: AbortSignal): Promise<() => Promise<Set<string>>> {
	const git = async (...args: string[]) => (await exec("git", args, {
		cwd: root, signal, encoding: "buffer", maxBuffer: 16 * 1024 * 1024,
	})).stdout;
	let mergeBase: string;
	try {
		if (!base.trim() || base.startsWith("-")) throw new Error("Expected a Git commit or ref");
		const commit = (await git("rev-parse", "--verify", "--end-of-options", `${base}^{commit}`)).toString().trim();
		const ancestors = (await git("merge-base", "--all", commit, "HEAD")).toString().trim().split("\n");
		if (ancestors.length !== 1 || !ancestors[0]) throw new Error("Expected a unique merge base with HEAD");
		mergeBase = ancestors[0];
	} catch (error) {
		if (signal?.aborted) throw new Error("Pipeline cancelled before execution");
		throw new Error(`Cannot resolve affected suite base ${JSON.stringify(base)} with HEAD; use an available ref with a unique merge base`, { cause: error });
	}
	const diff = ["diff", "--name-only", "-z", "--no-ext-diff", "--no-renames", "--no-relative", "--ignore-submodules=none"];
	return async () => {
		const lists = await Promise.all([
			git(...diff, mergeBase, "HEAD", "--"),
			git(...diff, "--cached", "HEAD", "--"),
			git(...diff, "--"),
			git("ls-files", "--full-name", "--others", "--exclude-standard", "-z"),
		]);
		return new Set(lists.flatMap(bytes => {
			const decoded = bytes.toString("utf8");
			if (!Buffer.from(decoded).equals(bytes)) throw new Error("Cannot select affected suites for non-UTF-8 Git paths");
			return decoded.split("\0").filter(Boolean);
		}));
	};
}

export function affectedSuites(config: Config, files: Set<string>): string[] {
	if (files.has(".pi/pipeline.yaml")) return Object.keys(config.suites);
	return Object.entries(config.suites).filter(([, suite]) => !suite.paths || suite.paths.some(prefix => {
		for (const file of files) {
			// Git can report only the ancestor when a directory is replaced by a file or a submodule.
			if (file === prefix || file.startsWith(`${prefix}/`) || prefix.startsWith(`${file}/`)) return true;
		}
		return false;
	})).map(([name]) => name);
}
