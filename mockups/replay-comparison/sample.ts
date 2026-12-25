export const scenarios = {
  cold: {
    name: "Dispatch",
    condition: "Cold cache",
    revision: "v1",
    use: "Compare how profiles handle a long, noisy session without a cache warmup.",
    checks: "Whether the agent retains earlier rules for labels, lanes and receipts. Records time and token use.",
    limits: "It doesn’t measure warm-cache behavior or general coding ability.",
  },
  warm: {
    name: "Dispatch (warm cache)",
    condition: "Warm cache",
    revision: "v1",
    use: "Compare the same long-session task when the provider’s cache is already warm.",
    checks: "The same label, lane and receipt rules, with a warmup before the measured task.",
    limits: "It doesn’t measure cold-cache behavior or guarantee the same cache hits on future runs.",
  },
} as const;

export type ScenarioId = keyof typeof scenarios;
export const profiles = {
  baseline: { name: "Baseline", revision: "v1", model: "GPT-6.2 Sol", extension: "Off", policy: "No pruning" },
  pruning: { name: "Codex pruning", revision: "v2", model: "GPT-6.2 Sol", extension: "Palimpsest", policy: "Prune eligible history" },
  observe: { name: "Codex observe", revision: "v1", model: "GPT-6.2 Sol", extension: "Palimpsest", policy: "Observe only" },
} as const;

export type ProfileId = keyof typeof profiles;
type SavedProfile = { name: string; revision: string; model: string; extension: string; policy: string };
export type Setup = { scenarioId: ScenarioId; baselineId: ProfileId; candidateId: ProfileId; perProfile: number };
export type Snapshot = Setup & { scenario: (typeof scenarios)[ScenarioId]; baseline: SavedProfile; candidate: SavedProfile };
export type Outcome = "Passed" | "Task failed" | "Runner error" | "Grader error";
export type Attempt = { role: "baseline" | "candidate"; round: number; outcome: Outcome; detail: string };
export type Comparison = {
  id: number;
  snapshot: Snapshot;
  attempts: Attempt[];
  status: "running" | "complete" | "cancelled";
};

export const defaults: Setup = { scenarioId: "cold", baselineId: "baseline", candidateId: "pruning", perProfile: 1 };

export function resolveSample(setup: Setup): Snapshot {
  return { ...setup, scenario: scenarios[setup.scenarioId], baseline: profiles[setup.baselineId], candidate: profiles[setup.candidateId] };
}

export function attempt(index: number, outcome: Outcome = "Passed"): Attempt {
  return {
    role: index % 2 === 0 ? "baseline" : "candidate",
    round: Math.floor(index / 2) + 1,
    outcome,
    detail: {
      Passed: "Dispatch contract passed",
      "Task failed": "Receipt format did not match the contract",
      "Runner error": "Agent process exited before submitting changes",
      "Grader error": "Contract check could not start",
    }[outcome],
  };
}

export function example(state: "mixed" | "changed"): Comparison {
  const snapshot = resolveSample({ ...defaults, perProfile: state === "mixed" ? 3 : 1 });
  if (state === "changed") snapshot.candidate = { ...snapshot.candidate, revision: "v1", policy: "Observe only" };
  const outcomes: Outcome[] = state === "mixed"
    ? ["Passed", "Task failed", "Runner error", "Passed", "Passed", "Grader error"]
    : ["Passed", "Passed"];
  return { id: 1, snapshot, status: "complete", attempts: outcomes.map((outcome, i) => attempt(i, outcome)) };
}

export function changedInputs(snapshot: Snapshot) {
  const current = resolveSample(snapshot);
  return (["baseline", "candidate"] as const).flatMap(role =>
    (["revision", "model", "extension", "policy"] as const).flatMap(field => {
      const before = snapshot[role][field];
      const after = current[role][field];
      return before === after ? [] : [{ name: current[role].name, field, before, after }];
    }),
  );
}
