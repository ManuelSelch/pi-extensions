/**
 * Shows Claude plan usage (5-hour and weekly windows) as a Pi status label.
 *
 * pi-claude-bridge forwards Claude Code's `rate_limit_event` to
 * `after_provider_response` as `anthropic-ratelimit-unified-*` headers (bridge
 * README, "Plan usage for footers"). Claude Code only sends the event when a
 * window changes, so the last values are cached in claude-limits.json and shown
 * again on the next start.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionContext, Theme, ThemeColor } from "@earendil-works/pi-coding-agent";

const STATUS_KEY = "claude-limits";
const STATE_FILE = "claude-limits.json";
const PREFIX = "anthropic-ratelimit-unified-";

const WINDOWS = [
	{ key: "5h", label: "5h" },
	{ key: "7d", label: "7d" },
] as const;

/** Where a draining window stops being background information and becomes a warning. */
const WARN_REMAINING = 30;
const CRITICAL_REMAINING = 10;

/** A header snapshot saved for the next start. */
type Saved = { headers: Record<string, string>; at: string };

/**
 * Keeps only the bridge's rate-limit headers and lowercases their names. HTTP
 * header names are case-insensitive, and the lookup below uses the canonical
 * lowercase form.
 */
export function rateLimitHeaders(headers: Record<string, string> | undefined): Record<string, string> {
	const result: Record<string, string> = {};
	for (const [name, value] of Object.entries(headers ?? {})) {
		const key = name.toLowerCase();
		if (key.startsWith(PREFIX)) result[key] = value;
	}
	return result;
}

/** Unix seconds, milliseconds, or an ISO date; `null` for anything else. */
export function resetDate(value: string | undefined): Date | null {
	if (!value) return null;
	const n = Number(value);
	const date = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Time until the reset as `5h`, `1d20h` or `12m`, like pi-usage's Codex countdown. */
export function resetCountdown(date: Date, now: Date = new Date()): string {
	const totalMinutes = Math.max(0, Math.ceil((date.getTime() - now.getTime()) / 60_000));
	const days = Math.floor(totalMinutes / 1_440);
	const hours = Math.floor((totalMinutes % 1_440) / 60);
	const minutes = totalMinutes % 60;
	if (days > 0) return `${days}d${hours > 0 ? `${hours}h` : minutes > 0 ? `${minutes}m` : ""}`;
	if (hours > 0) return `${hours}h${minutes > 0 ? `${minutes}m` : ""}`;
	return `${minutes}m`;
}

/**
 * The status text for the saved headers, or `undefined` when nothing is known
 * yet. It matches pi-usage's Codex label (`codex 100% ↻ 5h · 0% ↻ 1d20h`) and
 * shows the remaining share of each window. Colour is an accent: the
 * percentage carries the meaning in any host.
 */
export function renderUsage(headers: Record<string, string>, theme: Pick<Theme, "fg">, now: Date = new Date()): string | undefined {
	const parts = WINDOWS.flatMap(({ key, label }) => {
		const raw = headers[`${PREFIX}${key}-utilization`];
		if (raw === undefined) return [];
		const reset = resetDate(headers[`${PREFIX}${key}-reset`]);
		// Past the reset the saved figure is stale: the window has started over.
		const expired = reset !== null && reset.getTime() <= now.getTime();
		const remaining = expired ? 100 : Math.min(100, Math.max(0, Math.round((1 - Number(raw)) * 100)));
		const color: ThemeColor =
			remaining <= CRITICAL_REMAINING ? "error" : remaining <= WARN_REMAINING ? "warning" : "text";
		const value = theme.fg(color, `${remaining}%`);
		if (!reset || expired) return [`${label}:${value}`];
		return [`${value} ↻ ${resetCountdown(reset, now)}`];
	});
	return parts.length ? `claude ${parts.join(" · ")}` : undefined;
}

/** Providers whose usage counts against the Claude plan shown here. */
const CLAUDE_PROVIDERS = new Set(["claude-bridge", "anthropic"]);

export function isClaudeModel(model: { provider?: string } | undefined): boolean {
	return CLAUDE_PROVIDERS.has(model?.provider ?? "");
}

function stateFile(): string {
	return join(getAgentDir(), STATE_FILE);
}

function load(): Saved | null {
	try {
		return JSON.parse(readFileSync(stateFile(), "utf8"));
	} catch {
		return null;
	}
}

export default function claudeLimitsExtension(pi: ExtensionAPI): void {
	let saved = load();

	const render = (ctx: ExtensionContext) => {
		if (!ctx.hasUI) return;
		// RPC hosts can show status text without an initialized terminal theme.
		const theme = ctx.mode === "tui" ? ctx.ui.theme : { fg: (_color: ThemeColor, text: string) => text };
		const text = isClaudeModel(ctx.model) ? renderUsage(saved?.headers ?? {}, theme) : undefined;
		ctx.ui.setStatus(STATUS_KEY, text);
	};

	// The countdowns move on without a new event, so repaint once a minute.
	let timer: ReturnType<typeof setInterval> | undefined;
	pi.on("session_start", (_event, ctx) => {
		clearInterval(timer);
		timer = undefined;
		if (!ctx.hasUI) return;
		render(ctx);
		timer = setInterval(() => render(ctx), 60_000);
		timer.unref?.();
	});
	pi.on("session_shutdown", (_event, ctx) => {
		clearInterval(timer);
		timer = undefined;
		if (ctx.hasUI) ctx.ui.setStatus(STATUS_KEY, undefined);
	});
	// Pi has already applied the new model when this fires.
	pi.on("model_select", (_event, ctx) => render(ctx));

	pi.on("after_provider_response", (event, ctx) => {
		const incoming = rateLimitHeaders(event.headers);
		if (Object.keys(incoming).length === 0) return;
		// Merge: an event may carry only some windows.
		saved = { headers: { ...saved?.headers, ...incoming }, at: new Date().toISOString() };
		try {
			writeFileSync(stateFile(), JSON.stringify(saved, null, 2));
		} catch {}
		render(ctx);
	});
}
