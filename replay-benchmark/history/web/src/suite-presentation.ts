import type { SuiteSummary } from "../../domain/suite";
import { panel } from "./presentation";

export const suiteCard = `${panel} grid min-w-0 gap-3 p-4`;
export const suiteHead = "flex flex-wrap items-center justify-between gap-2";
export const suiteTable = "text-sm [&_thead]:bg-accent-wash [&_thead]:text-muted";
export const scenarioCount = (count: number) => `${count} ${count === 1 ? "scenario" : "scenarios"}`;
const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });
const points = new Intl.NumberFormat(undefined, { signDisplay: "exceptZero", maximumFractionDigits: 1 });
export const started = (run: SuiteSummary) => date.format(new Date(run.startedAt));
export const scoreLabel = (delta: number) => `${points.format(delta)} ${Math.abs(delta) === 1 ? "point" : "points"} overall`;
export const scoreColor = (delta: number) => delta < 0 ? "red" : delta > 0 ? "teal" : "gray";

export function suiteStatus(run: SuiteSummary): [string, string] {
  switch (run.status) {
    case "running": return ["Running", "blue"];
    case "cancelling": return ["Cancelling", "blue"];
    case "complete": return run.qualityDeltaPoints === null ? ["Incomplete", "yellow"] : ["Complete", "teal"];
    case "cancelled": return ["Cancelled", "gray"];
    case "interrupted": return ["Interrupted", "gray"];
    case "error": return ["Stopped", "orange"];
  }
}
