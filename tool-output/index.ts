import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const previewBytes = 8 * 1024;
const byteLength = (text: string) => Buffer.byteLength(text, "utf8");

// Move the cut to a UTF-8 code point boundary instead of showing a broken character.
function boundary(bytes: Buffer, offset: number) {
	while (offset > 0 && (bytes[offset] & 0xc0) === 0x80) offset--;
	return offset;
}

export default function capToolOutput(pi: ExtensionAPI) {
	pi.on("tool_result", async event => {
		if (event.toolName !== "codemode" || event.parentToolCallId !== undefined) return;
		const blocks = event.content.filter(block => block.type === "text");
		const output = blocks.map(block => block.text).join("\n\n");
		if (byteLength(output) <= previewBytes) return;

		let reference: string;
		try {
			const upstream = event.details as { fullOutputPath?: unknown } | undefined;
			let path: string;
			if (typeof upstream?.fullOutputPath === "string" && upstream.fullOutputPath) path = upstream.fullOutputPath;
			else {
				const dir = await mkdtemp(join(tmpdir(), "pi-codemode-"));
				path = join(dir, "output.txt");
				await writeFile(path, output, { mode: 0o600, flag: "wx" });
			}
			reference = `Full codemode text: ${path}\nSearch this file or read a bounded excerpt if needed.`;
		} catch {
			reference = "The full output could not be saved to a local file.";
		}

		const bytes = Buffer.from(output);
		const note = `\n\n[Codemode output shortened from ${bytes.length} bytes.]\n${reference}\n\n`;
		const budget = Math.max(0, previewBytes - byteLength(note) - 4);
		const head = Math.floor(budget / 2);
		const preview = bytes.toString("utf8", 0, boundary(bytes, head)) + note
			+ bytes.toString("utf8", boundary(bytes, bytes.length - (budget - head)));
		return { content: event.content.flatMap<(typeof event.content)[number]>(block => block.type !== "text" ? [block]
			: block === blocks[0] ? [{ type: "text" as const, text: preview }] : []) };
	});
}
