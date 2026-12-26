import { useState } from "react";
import { Badge } from "@mantine/core";
import { IconTerminal2 } from "@tabler/icons-react";
import { Results } from "./Results";
import { Scorecard } from "./Scorecard";
import { runs, type Run } from "./data";

export function Dashboard({ state }: { state: string | null }) {
  const [selected, setSelected] = useState<Run | undefined>(state === "scorecard" ? runs.at(-1) : state === "incomplete" ? runs[2] : undefined);
  return <>
    <header className="masthead">
      <div className="brand"><span className="brand-icon"><IconTerminal2 size={20} /></span><strong>Pi Bench</strong></div>
      <Badge radius="sm" variant="light" size="sm">Sample data</Badge>
    </header>
    <main className="workspace comparison-workspace viz-workspace">
      <nav className="viz-tabs" aria-label="Pi Bench">
        <a href="/?page=replay-comparison" target="_top">Run scenario</a>
        <a href="/?page=replay-suites&state=setup" target="_top">Run suite</a>
        <span aria-current="page">Suite results</span>
      </nav>
      <div className="page-title viz-page-title"><h1>Suite results</h1></div>
      <div hidden={!!selected}><Results runs={runs} open={setSelected} /></div>
      {selected && <Scorecard key={selected.id} run={selected} back={() => setSelected(undefined)} />}
    </main>
  </>;
}
