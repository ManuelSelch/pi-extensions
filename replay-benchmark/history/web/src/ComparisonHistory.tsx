import { Badge, Button } from "@mantine/core";
import type { Comparison } from "../../domain/comparison";
import { isLive, statusLabels } from "./ComparisonRun";
import styles from "./comparison.module.css";

export function ComparisonHistory({ comparisons, open, unavailable }: {
  comparisons: Comparison[]; open: (id: string) => void; unavailable: boolean;
}) {
  if (!comparisons.length && !unavailable) return null;
  return <section className={styles.history} aria-labelledby="saved-comparisons">
    <h2 id="saved-comparisons">Comparisons</h2>
    {unavailable && <p className="text-sm text-muted" role="status">Couldn’t load saved comparisons.</p>}
    <ul>{comparisons.map(item => <li key={item.id}>
      <Button variant="subtle" size="compact-sm" onClick={() => open(item.id)}>{item.scenario.name} #{item.id.slice(0, 8)}</Button>
      <span>{item.baseline.name} vs {item.candidate.name}</span>
      <Badge variant="light" color={isLive(item.status) ? "blue" : item.status === "complete" ? "teal" : "gray"}>{statusLabels[item.status]}</Badge>
    </li>)}</ul>
  </section>;
}
