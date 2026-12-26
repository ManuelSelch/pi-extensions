export const cases = [
  { id: "ext", name: "EXT-1: Opt-in workflow", condition: "Calibration" },
  { id: "asm", name: "ASM-29: Pickup slip", condition: "Single request" },
  { id: "dispatch", name: "Dispatch: Long context", condition: "No warmup" },
] as const;
export type Case = (typeof cases)[number];
export type Role = "baseline" | "candidate";
export type State = "setup" | "results" | "complete" | "incomplete" | "empty" | "unavailable";
export type Run = {
  id: string;
  startedAt: string;
  count: number;
  status: "running" | "complete" | "cancelled";
  incomplete?: boolean;
};
export function runStatus(run: Run) {
  if (run.status === "running") return { label: "Running", color: "blue" };
  if (run.status === "cancelled") return { label: "Cancelled", color: "gray" };
  if (run.incomplete) return { label: "Incomplete", color: "yellow" };
  return { label: "Complete", color: "teal" };
}
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
export function runDate(run: Run) {
  return dateFormat.format(new Date(run.startedAt));
}
export const profileNames: Record<Role, string> = { baseline: "Stock Pi", candidate: "Pi with Palimpsest" };
export function pair(taskIndex: number, round: number): [Role, Role] {
  return (taskIndex + round - 1) % 2 === 0 ? ["baseline", "candidate"] : ["candidate", "baseline"];
}
export const schedule = cases.flatMap((scenario, index) => [1, 2, 3].flatMap(round =>
  pair(index, round).map(role => ({ scenario, round, role }))));
export const sampleRuns: Run[] = [
  { id: "sample-2", startedAt: "2025-12-24T11:40:00", count: schedule.length, status: "complete" },
  { id: "sample-1", startedAt: "2025-12-23T09:15:00", count: schedule.length, status: "complete", incomplete: true },
];
export const qualitySummary = "−11.1 points overall";

export function result(index: number, incomplete?: boolean) {
  const { scenario, role, round } = schedule[index];
  if (scenario.id === "asm" && role === "candidate" && round === 2 && incomplete) return "Grader error";
  if (scenario.id === "dispatch" && role === "candidate" && round === 2) return "Failed";
  return "Passed";
}
