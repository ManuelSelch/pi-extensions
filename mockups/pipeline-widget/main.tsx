import { createRoot } from "react-dom/client";
import { Box, MantineProvider, createTheme } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import { Agentation } from "agentation";
import { seedAgentationSettings } from "../dev-toolbar/agentation-settings";
import "@mantine/core/styles.css";
import "./styles.css";
import "../dev-toolbar/embed.css";

type Tone = "muted" | "active" | "error";
type Row = { text: string; tone: Tone; depth?: number };
const states: Record<string, Row[]> = {
  fresh: [{ text: "○ Local  0/19 run", tone: "muted" }],
  mixed: [
    { text: "✗ Local  1/19  just now", tone: "error" },
    { text: "✗ checks  just now", tone: "error", depth: 1 },
    { text: "✗ lint  just now", tone: "error", depth: 2 },
    { text: "  2 jobs not run", tone: "muted", depth: 2 },
    { text: "› typecheck running 8s", tone: "active", depth: 1 },
    { text: "○ release (6 jobs, not run)", tone: "muted", depth: 1 },
    { text: "  15 suites not run", tone: "muted", depth: 1 },
  ],
  prepare: [
    { text: "✗ Local  0/19 run", tone: "error" },
    { text: "✗ prepare  just now", tone: "error", depth: 1 },
  ],
};

function PipelineWidget({ rows }: { rows: Row[] }) {
  return (
    <Box component="section" className="pipeline-widget" aria-label="Pipeline widget" data-element="pipeline-widget">
      <details open>
        <summary><IconChevronDown size={16} aria-hidden="true" />pipeline</summary>
        <ul className="pipeline-rows">
          {rows.map(({ text, tone, depth = 0 }) => (
            <li key={text} data-element={text.trim()} data-tone={tone} style={{ paddingInlineStart: depth * 14 }}>{text}</li>
          ))}
        </ul>
      </details>
    </Box>
  );
}

const params = new URLSearchParams(location.search);
document.body.toggleAttribute("data-dev-preview", params.get("embed") === "1");
if (import.meta.env.DEV) seedAgentationSettings();
const theme = createTheme({ defaultRadius: "md" });
createRoot(document.getElementById("root")!).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <main><PipelineWidget rows={states[params.get("state") ?? "fresh"] ?? states.fresh} /></main>
    {import.meta.env.DEV && <Agentation className="mockup-annotation-toolbar" />}
  </MantineProvider>,
);
