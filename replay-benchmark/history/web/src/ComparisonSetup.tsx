import { Button, SegmentedControl, Select } from "@mantine/core";
import { IconPlayerPlay } from "@tabler/icons-react";
import type { Catalog } from "../../domain/comparison";
import styles from "./comparison.module.css";

export type Setup = { scenarioId: string; baselineId: string; candidateId: string; perProfile: number };
export const emptySetup: Setup = { scenarioId: "", baselineId: "", candidateId: "", perProfile: 1 };

export function ComparisonSetup({ catalog, setup, setSetup, launch, busy }: {
  catalog: Catalog;
  setup: Setup;
  setSetup: (setup: Setup) => void;
  launch: () => void;
  busy: boolean;
}) {
  const scenario = catalog.scenarios.find(item => item.id === setup.scenarioId);
  const baseline = catalog.profiles.find(item => item.id === setup.baselineId);
  const candidate = catalog.profiles.find(item => item.id === setup.candidateId);
  const profiles = catalog.profiles.map(item => ({ value: item.id, label: item.name }));
  const repeat = setup.perProfile > 1;
  const same = !!baseline && baseline === candidate;
  const keys = [...new Set([...Object.keys(baseline?.settings ?? {}), ...Object.keys(candidate?.settings ?? {})])];
  const differences = keys.flatMap(label => {
    const before = baseline?.settings[label] ?? "—";
    const after = candidate?.settings[label] ?? "—";
    return before === after ? [] : [{ label, before, after }];
  });
  const hiddenDiffers = baseline && candidate && baseline.otherInputs !== candidate.otherInputs;
  return <form className={styles.stack} onSubmit={event => {
    event.preventDefault();
    if (scenario && baseline && candidate && !same && !busy) launch();
  }}>
    <section className={styles.section} aria-labelledby="scenario-heading">
      <h2 id="scenario-heading"><span className={styles.step}>1</span> Scenario</h2>
      <div className={styles.fields}>
        <Select disabled={busy} aria-label="Saved scenario" placeholder="Choose a saved scenario"
          data={catalog.scenarios.map(item => ({ value: item.id, label: item.name }))} value={scenario?.id ?? null}
          allowDeselect={false} onChange={value => { if (value) setSetup({ ...setup, scenarioId: value }); }}
          renderOption={({ option }) => <span className={styles.scenarioOption}><strong>{option.label}</strong>
            <small>{catalog.scenarios.find(item => item.id === option.value)?.use}</small></span>} />
        {scenario && <dl className={styles.guidance} aria-live="polite">
          <div><dt>Use when</dt><dd>{scenario.use}</dd></div>
          <div><dt>What it checks</dt><dd>{scenario.checks}</dd></div>
          <div><dt>What it doesn’t tell you</dt><dd>{scenario.limits}</dd></div>
        </dl>}
      </div>
    </section>
    <section className={styles.section} aria-labelledby="profile-heading">
      <h2 id="profile-heading"><span className={styles.step}>2</span> Profiles</h2>
      <div className={styles.fields}>
        <div className={styles.columns}>
          <Select label="Baseline" data={profiles} placeholder="Choose a saved profile" disabled={busy}
            value={baseline?.id ?? null} allowDeselect={false}
            onChange={value => { if (value) setSetup({ ...setup, baselineId: value }); }} />
          <Select label="Candidate" data={profiles} placeholder="Choose a saved profile" disabled={busy}
            value={candidate?.id ?? null} allowDeselect={false}
            onChange={value => { if (value) setSetup({ ...setup, candidateId: value }); }} />
        </div>
        {baseline && candidate && <div className={styles.diff} aria-live="polite">
          {same ? <p className="text-red-700">Choose two different saved profiles.</p> : <>
            <table>
              <thead><tr><th scope="col">What differs</th><th scope="col">Baseline</th><th scope="col">Candidate</th></tr></thead>
              <tbody>{differences.map(({ label, before, after }) => <tr key={label}><th scope="row">{label}</th><td>{before}</td><td>{after}</td></tr>)}</tbody>
            </table>
            {!differences.length && !hiddenDiffers && <p>No differences in the displayed settings.</p>}
            {hiddenDiffers && <p>Other saved runner inputs differ.</p>}
            {baseline.settings.Model && baseline.settings.Model === candidate.settings.Model && <p>Same model: {baseline.settings.Model}</p>}
          </>}
        </div>}
      </div>
    </section>
    <section className={styles.section} aria-labelledby="attempts-heading">
      <h2 id="attempts-heading"><span className={styles.step}>3</span> Attempts</h2>
      <div className={styles.fields}>
        <div className={styles.options}>
          <SegmentedControl role="group" aria-label="Run mode" disabled={busy} value={repeat ? "repeat" : "quick"}
            data={[{ value: "quick", label: "Quick check" }, { value: "repeat", label: "Repeat" }]}
            onChange={mode => setSetup({ ...setup, perProfile: mode === "quick" ? 1 : 3 })} />
          {repeat && <Select label="Attempts per profile" disabled={busy} data={["2", "3", "4", "5"]} value={String(setup.perProfile)}
            allowDeselect={false} onChange={value => { if (value) setSetup({ ...setup, perProfile: Number(value) }); }} />}
        </div>
        <div className={styles.launch}>
          <div aria-live="polite"><strong>{setup.perProfile * 2} live attempts</strong><small>{setup.perProfile} per profile</small></div>
          <Button type="submit" loading={busy} disabled={!scenario || !baseline || !candidate || same}
            leftSection={<IconPlayerPlay size={16} />}>Run comparison</Button>
        </div>
      </div>
    </section>
  </form>;
}
