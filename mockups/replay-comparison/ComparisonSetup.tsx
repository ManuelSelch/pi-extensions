import { Button, SegmentedControl, Select } from "@mantine/core";
import { IconPlayerPlay } from "@tabler/icons-react";
import { profiles, scenarios, type ProfileId, type ScenarioId, type Setup } from "./sample";

const scenarioOptions = Object.entries(scenarios).map(([value, item]) => ({ value, label: item.name }));
const profileOptions = Object.entries(profiles).map(([value, item]) => ({ value, label: item.name }));

export function ComparisonSetup({ setup, setSetup, launch, launchLabel = "Run comparison" }: {
  setup: Setup; setSetup: (setup: Setup) => void; launch: () => void; launchLabel?: string;
}) {
  const scenario = scenarios[setup.scenarioId];
  const baseline = profiles[setup.baselineId];
  const candidate = profiles[setup.candidateId];
  const repeat = setup.perProfile > 1;
  const differences = ([
    ["Model", baseline.model, candidate.model],
    ["Extension", baseline.extension, candidate.extension],
    ["Context policy", baseline.policy, candidate.policy],
  ] as const).filter(([, before, after]) => before !== after);
  const same = setup.baselineId === setup.candidateId;

  return <form className="setup" onSubmit={event => { event.preventDefault(); if (!same) launch(); }}>
    <section className="panel setup-section" aria-labelledby="scenario-heading">
      <h2 id="scenario-heading"><span className="step">1</span> Scenario</h2>
      <div className="section-fields">
        <Select aria-label="Saved scenario" data={scenarioOptions} value={setup.scenarioId} allowDeselect={false}
          onChange={value => { if (value) setSetup({ ...setup, scenarioId: value as ScenarioId }); }}
          renderOption={({ option }) => <span className="scenario-option"><strong>{option.label}</strong><small>{scenarios[option.value as ScenarioId].use}</small></span>} />
        <dl className="scenario-notes" data-element="scenario-guidance" aria-live="polite">
          <div><dt>Use when</dt><dd>{scenario.use}</dd></div>
          <div><dt>What it checks</dt><dd>{scenario.checks}</dd></div>
          <div><dt>What it doesn’t tell you</dt><dd>{scenario.limits}</dd></div>
        </dl>
      </div>
    </section>
    <section className="panel setup-section" aria-labelledby="profile-heading">
      <h2 id="profile-heading"><span className="step">2</span> Profiles</h2>
      <div className="section-fields">
        <div className="two-columns">
          <Select label="Baseline" data={profileOptions} value={setup.baselineId} allowDeselect={false}
            onChange={value => { if (value) setSetup({ ...setup, baselineId: value as ProfileId }); }} />
          <Select label="Candidate" data={profileOptions} value={setup.candidateId} allowDeselect={false}
            onChange={value => { if (value) setSetup({ ...setup, candidateId: value as ProfileId }); }} />
        </div>
        <div className="profile-diff" data-element="profile-differences" aria-live="polite">
          {same ? <p className="notice">Choose two different saved profiles.</p> : <>
            <table>
              <thead><tr><th scope="col">What differs</th><th scope="col">Baseline</th><th scope="col">Candidate</th></tr></thead>
              <tbody>{differences.map(([label, base, next]) => <tr key={label}><th scope="row">{label}</th><td>{base}</td><td>{next}</td></tr>)}</tbody>
            </table>
            {!differences.length && <p>No differences in the displayed settings.</p>}
            {baseline.model === candidate.model && <p>Same model: {baseline.model}</p>}
          </>}
        </div>
      </div>
    </section>
    <section className="panel setup-section" aria-labelledby="attempts-heading">
      <h2 id="attempts-heading"><span className="step">3</span> Attempts</h2>
      <div className="section-fields">
        <div className="attempt-options">
          <SegmentedControl aria-label="Run mode" value={repeat ? "repeat" : "quick"}
            data={[{ value: "quick", label: "Quick check" }, { value: "repeat", label: "Repeat" }]}
            onChange={mode => setSetup({ ...setup, perProfile: mode === "quick" ? 1 : 3 })} />
          {repeat && <Select label="Attempts per profile" data={["2", "3", "4", "5"]} value={String(setup.perProfile)}
            allowDeselect={false} onChange={value => { if (value) setSetup({ ...setup, perProfile: Number(value) }); }} />}
        </div>
        <div className="launch-bar" data-element="launch-summary">
          <div aria-live="polite"><strong>{setup.perProfile * 2} live attempts</strong><small>{setup.perProfile} per profile</small></div>
          <Button type="submit" disabled={same} leftSection={<IconPlayerPlay size={16} />}>{launchLabel}</Button>
        </div>
      </div>
    </section>
  </form>;
}
