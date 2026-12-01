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

/** Where a filling window stops being background information and becomes a warning. */
const WARN_PERCENT = 70;
const CRITICAL_PERCENT = 90;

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

/** A clock time for today, or a short weekday and time for another day. */
export function resetText(date: Date | null, now: Date = new Date()): string {
	if (!date) return "";
	const time = date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
	return date.toDateString() === now.toDateString()
		? time
		: `${date.toLocaleDateString("de-DE", { weekday: "short" })} ${time}`;
}

/**
 * The status text for the saved headers, or `undefined` when nothing is known
 * yet. Colour is an accent: the percentage carries the meaning in any host.
 */
export function renderUsage(headers: Record<string, string>, theme: Theme, now: Date = new Date()): string | undefined {
	const parts = WINDOWS.flatMap(({ key, label }) => {
		const raw = headers[`${PREFIX}${key}-utilization`];
		if (raw === undefined) return [];
		const percent = Math.round(Number(raw) * 100);
		// Past the reset the saved figure is stale: the window has started over.
		const reset = resetDate(headers[`${PREFIX}${key}-reset`]);
		if (reset && reset.getTime() < now.getTime()) return [theme.fg("dim", `${label} –`)];
		const color: ThemeColor = percent >= CRITICAL_PERCENT ? "error" : percent >= WARN_PERCENT ? "warning" : "text";
		// The reset time only matters once a window is filling up.
		const when = percent >= WARN_PERCENT ? resetText(reset, now) : "";
		const value = theme.fg(color, `${percent}%`) + (when ? theme.fg("dim", ` ${when}`) : "");
		return [theme.fg("muted", `${label} `) + value];
	});
	return parts.length ? parts.join(" | ") : undefined;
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
		const theme = (ctx.ui as { theme?: Theme }).theme;
		if (!theme?.fg) return;
		const text = isClaudeModel(ctx.model) ? renderUsage(saved?.headers ?? {}, theme) : undefined;
		ctx.ui.setStatus(STATUS_KEY, text);
	};

	pi.on("session_start", (_event, ctx) => render(ctx));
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

	// The reset times move on without a new event.
	pi.on("turn_end", (_event, ctx) => render(ctx));
}
